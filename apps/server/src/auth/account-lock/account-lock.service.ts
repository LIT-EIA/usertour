import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'nestjs-prisma';

import { UnknownError } from '@/common/errors';
import { MailService } from '@/common/mail/mail.service';
import { formatEmailDates } from '@/utils/email-date';
import { namePersonalisation } from '@/utils/person-name';

import {
  MFA_CODE_TTL_MS,
  MFA_TRUSTED_DEVICE_TTL_MS,
  transition,
  type LockEvent,
  type LockNotice,
  type LockOutcome,
  type LockSnapshot,
  type LockTransition,
} from './account-lock.state';

/** Compare-and-swap retries before giving up on a heavily contended row. */
const MAX_APPLY_ATTEMPTS = 5;
const MFA_CODE_DIGITS = 6;
const MFA_CODE_RANGE = 10 ** MFA_CODE_DIGITS;
/** Random bytes in a trusted-device token (256 bits, so a plain SHA-256 is enough to store it). */
const TRUSTED_DEVICE_TOKEN_BYTES = 32;

const LOCK_FIELDS = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  lockState: true,
  lockedAt: true,
  failedLoginCount: true,
  passwordResetCount: true,
  failedMfaCount: true,
  mfaCodeSentCount: true,
  mfaCodeHash: true,
  mfaCodeExpiresAt: true,
} satisfies Prisma.UserSelect;

type LockedUser = Prisma.UserGetPayload<{ select: typeof LOCK_FIELDS }>;

export interface AppliedLockEvent {
  outcome: LockOutcome;
  /** Lock state after the event. */
  lockState: LockSnapshot['lockState'];
}

export interface ApplyOptions {
  /** Extra writes committed together with the transition when its outcome is ALLOWED. */
  onAllowed?: (tx: Prisma.TransactionClient) => Promise<void>;
}

/**
 * Applies `account-lock.state` transitions to a user atomically and handles MFA codes.
 *
 * Each event reads the user's lock fields, computes the transition, and writes it with an
 * `updateMany` whose `where` matches the snapshot it read. If another request changed the row
 * meanwhile, nothing is written and the event is re-evaluated on fresh data, so two parallel
 * attempts can never both pass a limit.
 */
@Injectable()
export class AccountLockService {
  private readonly logger = new Logger(AccountLockService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
  ) {}

  isMfaEnabled(): boolean {
    return this.configService.get<boolean>('auth.mfa.enabled') === true;
  }

  /**
   * Apply an event to a user. `event` may be a function of the current snapshot, for events
   * that depend on stored data (the MFA code comparison).
   * Returns null when the user doesn't exist.
   */
  async apply(
    userId: string,
    event: LockEvent | ((snapshot: LockSnapshot) => LockEvent),
    options: ApplyOptions = {},
  ): Promise<AppliedLockEvent | null> {
    for (let attempt = 0; attempt < MAX_APPLY_ATTEMPTS; attempt++) {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: LOCK_FIELDS,
      });
      if (!user) {
        return null;
      }

      const now = new Date();
      const resolvedEvent = typeof event === 'function' ? event(user) : event;
      const result = transition(user, resolvedEvent, now);

      let mfaCode: string | undefined;
      const data: Prisma.UserUpdateManyMutationInput = { ...result.patch };
      if (result.outcome === 'ISSUE_MFA_CODE') {
        mfaCode = this.generateMfaCode();
        data.mfaCodeHash = this.hashMfaCode(mfaCode);
        data.mfaCodeExpiresAt = new Date(now.getTime() + MFA_CODE_TTL_MS);
      }

      const committed = await this.commit(user, data, result, options);
      if (!committed) {
        this.logger.debug(`Lock state of user ${userId} changed concurrently, retrying`);
        continue;
      }

      this.logNotices(user, result.notices, resolvedEvent);
      if (mfaCode) {
        await this.deliverMfaCode(user, mfaCode, now);
      }
      return { outcome: result.outcome, lockState: result.patch.lockState ?? user.lockState };
    }

    this.logger.error(`Could not apply lock event to user ${userId}: too much contention`);
    throw new UnknownError();
  }

  /** Whether an OAuth login is allowed (refused only when hard-locked). */
  isOAuthLoginAllowed(user: LockSnapshot & { id: string }): boolean {
    const allowed = transition(user, { type: 'OAUTH_LOGIN' }, new Date()).outcome === 'ALLOWED';
    if (!allowed) {
      this.logger.warn(`OAuth login refused for user ${user.id}: account is ${user.lockState}`);
    }
    return allowed;
  }

  /** Constant-time comparison of a submitted code with the stored HMAC. */
  mfaCodeMatches(storedHash: string | null, submittedCode: string): boolean {
    if (!storedHash) {
      return false;
    }
    const expected = Buffer.from(storedHash, 'hex');
    const actual = Buffer.from(this.hashMfaCode(submittedCode.trim()), 'hex');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  /**
   * Remember this browser for the user (rule 12): returns the token to put in the cookie.
   * The user's expired devices are cleaned up at the same time.
   */
  async trustDevice(userId: string): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(TRUSTED_DEVICE_TOKEN_BYTES).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + MFA_TRUSTED_DEVICE_TTL_MS);
    await this.prisma.$transaction([
      this.prisma.mfaTrustedDevice.deleteMany({ where: { userId, expiresAt: { lte: now } } }),
      this.prisma.mfaTrustedDevice.create({
        data: { userId, tokenHash: this.hashDeviceToken(token), expiresAt },
      }),
    ]);
    this.logger.log(`MFA trusted device added for user ${userId} until ${expiresAt.toISOString()}`);
    return { token, expiresAt };
  }

  /** Whether `token` (from the cookie) is an unexpired remembered device of this user. */
  async isTrustedDevice(userId: string, token?: string): Promise<boolean> {
    if (!token) {
      return false;
    }
    const device = await this.prisma.mfaTrustedDevice.findUnique({
      where: { tokenHash: this.hashDeviceToken(token) },
    });
    return !!device && device.userId === userId && device.expiresAt.getTime() > Date.now();
  }

  /** Forget every remembered device of the user, e.g. after a password change (rule 12). */
  async forgetTrustedDevices(userId: string): Promise<void> {
    const { count } = await this.prisma.mfaTrustedDevice.deleteMany({ where: { userId } });
    if (count > 0) {
      this.logger.log(`Forgot ${count} MFA trusted device(s) of user ${userId}`);
    }
  }

  private hashDeviceToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private async commit(
    user: LockedUser,
    data: Prisma.UserUpdateManyMutationInput,
    result: LockTransition,
    options: ApplyOptions,
  ): Promise<boolean> {
    const hasUserChanges = Object.keys(data).length > 0;
    const hasOtherWrites =
      result.invalidateResetCodes ||
      result.forgetTrustedDevices ||
      (result.outcome === 'ALLOWED' && !!options.onAllowed);
    if (!hasUserChanges && !hasOtherWrites) {
      return true;
    }

    return this.prisma.$transaction(async (tx) => {
      // Compare-and-swap: only write if the row still matches what the transition was based on.
      // Setting updatedAt keeps `data` non-empty when the patch itself is empty.
      const { count } = await tx.user.updateMany({
        where: {
          id: user.id,
          lockState: user.lockState,
          failedLoginCount: user.failedLoginCount,
          passwordResetCount: user.passwordResetCount,
          failedMfaCount: user.failedMfaCount,
          mfaCodeSentCount: user.mfaCodeSentCount,
          mfaCodeHash: user.mfaCodeHash,
        },
        data: { ...data, updatedAt: new Date() },
      });
      if (count === 0) {
        return false;
      }
      if (result.invalidateResetCodes) {
        await tx.code.deleteMany({ where: { userId: user.id } });
      }
      if (result.forgetTrustedDevices) {
        await tx.mfaTrustedDevice.deleteMany({ where: { userId: user.id } });
      }
      if (result.outcome === 'ALLOWED' && options.onAllowed) {
        await options.onAllowed(tx);
      }
      return true;
    });
  }

  private generateMfaCode(): string {
    return randomInt(0, MFA_CODE_RANGE).toString().padStart(MFA_CODE_DIGITS, '0');
  }

  private hashMfaCode(code: string): string {
    const secret = this.configService.get<string>('auth.mfa.codeSecret');
    if (!secret) {
      this.logger.error('MFA_CODE_SECRET is not set; it is required when MFA_ENABLED=true');
      throw new UnknownError();
    }
    return createHmac('sha256', secret).update(code).digest('hex');
  }

  /**
   * Email the code. Failures propagate: the code is already stored, and the user can ask for
   * a new one with "Resend code".
   * @throws MailServiceConfigError | MailSendError
   */
  private async deliverMfaCode(user: LockedUser, code: string, issuedAt: Date): Promise<void> {
    await this.mailService.send({
      to: user.email,
      template: 'mfaCode',
      personalisation: {
        ...namePersonalisation(user),
        ...formatEmailDates(issuedAt),
        verificationCode: code,
        resetPasswordUrl: await this.accountSettingsPath(user.id),
      },
    });
    this.logger.log(`MFA code sent to user ${user.id}`);
  }

  /**
   * Path of the account settings page (where the password is changed) in the user's active
   * project, else their oldest one. The template prepends the hardcoded domain.
   */
  private async accountSettingsPath(userId: string): Promise<string> {
    const membership = await this.prisma.userOnProject.findFirst({
      where: { userId, projectId: { not: null } },
      orderBy: [{ actived: 'desc' }, { createdAt: 'asc' }],
      select: { projectId: true },
    });
    if (!membership) {
      this.logger.warn(`User ${userId} has no project; MFA email links to the app root`);
      return '/';
    }
    return `/project/${membership.projectId}/settings/account`;
  }

  private logNotices(user: LockedUser, notices: LockNotice[], event: LockEvent): void {
    const messages: Record<LockNotice, string> = {
      LOCKED: 'soft-locked after too many failed password attempts',
      MFA_LOCKED: 'MFA-locked after too many wrong codes',
      MFA_REQUEST_LOCKED: 'MFA request-locked after too many codes sent',
      HARD_LOCKED:
        'hard-locked after too many password reset requests; a tenant Admin or Super Admin must unlock it',
      UNLOCKED: `unlocked (${event.type})`,
    };
    for (const notice of notices) {
      // TODO(email): notify the user by email that their account was ${notice}.
      this.logger.log(`Account of ${user.email} (user ${user.id}) ${messages[notice]}`);
    }
  }
}
