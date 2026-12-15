import { initialization } from '@/common/initialization/initialization';
import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role, User } from '@prisma/client';
import { PrismaService } from 'nestjs-prisma';
import { SignupInput } from './dto/signup.input';
import { Common } from './models/common.model';
import { CookieOptions, Response } from 'express';
import { TokenData } from './dto/auth.dto';
import type { JwtDto } from './dto/jwt.dto';
import { PasswordService } from './password.service';
import {
  ACCESS_TOKEN_COOKIE,
  MFA_TRUST_COOKIE,
  REFRESH_TOKEN_COOKIE,
  UID_COOKIE,
} from '@/utils/cookie';
import { omit } from '@/utils/typesafe';
import { namePersonalisation, normalizeNamePart } from '@/utils/person-name';
import type { PersonName } from '@/utils/person-name';
import ms from 'ms';
import { AuthConfigItem } from './models/auth.model';
import {
  AccountNotFoundError,
  AuthenticationExpiredError,
  EmailAlreadyRegistered,
  InvalidCredentialsError,
  InvalidMfaCodeError,
  InvalidVerificationSession,
  MfaCodeNotSentError,
  InviteOnlyError,
  NoTenantError,
  UnknownError,
} from '@/common/errors';
import { TeamService } from '@/team/team.service';
import { MailService } from '@/common/mail/mail.service';
import { buildTenantCreateData } from '@/projects/tenant-defaults';
import { countSuperAdmins, isSuperAdmin } from '@/common/tenancy/tenant-access';
import {
  QUEUE_SEND_MAGIC_LINK_EMAIL,
  QUEUE_SEND_RESET_PASSWORD_EMAIL,
  QUEUE_INITIALIZE_PROJECT,
} from '@/common/consts/queen';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { AccountLockService } from './account-lock/account-lock.service';
import { MFA_CODE_TTL_MS, MFA_TRUSTED_DEVICE_TTL_MS } from './account-lock/account-lock.state';

/** `tokenType` claim of the MFA challenge token; `JwtStrategy` rejects it as an access token. */
export const MFA_CHALLENGE_TOKEN_TYPE = 'mfa_challenge';

interface MfaChallengePayload {
  userId: string;
  inviteCode?: string;
  tokenType: string;
}

/** Password login step result: session tokens, or an MFA challenge when MFA is on. */
export type LoginOutcome =
  | { mfaRequired: false; tokens: TokenData }
  | { mfaRequired: true; mfaToken: string };

@Injectable()
export class AuthService {
  private logger = new Logger(AuthService.name);
  private dummyPasswordHash?: string;

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly configService: ConfigService,
    private readonly teamService: TeamService,
    private readonly accountLockService: AccountLockService,
    private readonly mailService: MailService,
    @InjectQueue(QUEUE_SEND_MAGIC_LINK_EMAIL) private emailQueue: Queue,
    @InjectQueue(QUEUE_SEND_RESET_PASSWORD_EMAIL) private resetPasswordQueue: Queue,
    @InjectQueue(QUEUE_INITIALIZE_PROJECT) private initializeProjectQueue: Queue,
  ) {}

  /**
   * Email/password is the only sign-in method since third-party sign-in was removed,
   * so it is always enabled: a switch here could leave no way to sign in at all.
   */
  getAuthConfig(): AuthConfigItem[] {
    return [{ provider: 'email' }];
  }

  /**
   * Open registration creates a tenant whose creator is its Super Admin, so it only bootstraps
   * a fresh instance. Once a Super Admin exists, tenants and accounts come from them and invites.
   */
  private async assertTenantBootstrapAllowed(): Promise<void> {
    if ((await countSuperAdmins(this.prisma)) > 0) {
      throw new InviteOnlyError();
    }
  }

  private isInviteOnly(): boolean {
    return this.configService.get<boolean>('auth.inviteOnly') !== false;
  }

  /**
   * Block every self-registration path when invite-only mode is on.
   * Accounts may then only be created through `signup` with a valid team invite code.
   */
  private assertOpenRegistrationAllowed(): void {
    if (this.isInviteOnly()) {
      throw new InviteOnlyError();
    }
  }

  cookieOptions(key: string): CookieOptions {
    const baseOptions: CookieOptions = {
      secure: this.configService.get('auth.cookie.secure'),
      sameSite: 'strict',
      path: '/',
    };

    if (this.configService.get('auth.cookie.domain')) {
      baseOptions.domain = this.configService.get('auth.cookie.domain');
    }

    switch (key) {
      case UID_COOKIE:
        return {
          ...baseOptions,
          expires: new Date(Date.now() + ms(this.configService.get('auth.jwt.refreshExpiresIn'))),
        };
      case ACCESS_TOKEN_COOKIE:
        return {
          ...baseOptions,
          httpOnly: true,
          expires: new Date(Date.now() + ms(this.configService.get('auth.jwt.expiresIn'))),
        };
      case REFRESH_TOKEN_COOKIE:
        return {
          ...baseOptions,
          httpOnly: true,
          expires: new Date(Date.now() + ms(this.configService.get('auth.jwt.refreshExpiresIn'))),
        };
      case MFA_TRUST_COOKIE:
        return {
          ...baseOptions,
          httpOnly: true,
          expires: new Date(Date.now() + MFA_TRUSTED_DEVICE_TTL_MS),
        };
      default:
        return baseOptions;
    }
  }

  setAuthCookie(res: Response, { uid, accessToken, refreshToken }: TokenData) {
    return res
      .cookie(UID_COOKIE, uid, this.cookieOptions(UID_COOKIE))
      .cookie(ACCESS_TOKEN_COOKIE, accessToken, this.cookieOptions(ACCESS_TOKEN_COOKIE))
      .cookie(REFRESH_TOKEN_COOKIE, refreshToken, this.cookieOptions(REFRESH_TOKEN_COOKIE));
  }

  /** Remember this browser for MFA (rule 12). Not cleared on logout, on purpose. */
  setMfaTrustCookie(res: Response, token: string) {
    return res.cookie(MFA_TRUST_COOKIE, token, this.cookieOptions(MFA_TRUST_COOKIE));
  }

  clearAuthCookie(res: Response) {
    const clearOptions = omit(this.cookieOptions(UID_COOKIE), ['expires']);

    return res
      .clearCookie(UID_COOKIE, clearOptions)
      .clearCookie(ACCESS_TOKEN_COOKIE, clearOptions)
      .clearCookie(REFRESH_TOKEN_COOKIE, clearOptions);
  }

  /** Create a session: a refresh token whose `jti` is the session id (`sid`) of its access tokens. */
  private async generateRefreshToken(
    userId: string,
  ): Promise<{ refreshToken: string; jti: string }> {
    const jti = randomBytes(32).toString('hex');

    // Create a standard JWT refresh token
    const refreshToken = this.jwtService.sign(
      {
        userId,
        jti,
        tokenType: 'refresh',
      },
      {
        secret: this.configService.get('auth.jwt.refreshSecret'), // 使用单独的 refresh token 密钥
        expiresIn: this.configService.get('auth.jwt.refreshExpiresIn'),
      },
    );

    // Store token metadata in database for revocation support
    await this.prisma.refreshToken.create({
      data: {
        jti,
        userId,
        hashedToken: refreshToken,
        expiresAt: new Date(Date.now() + ms(this.configService.get('auth.jwt.refreshExpiresIn'))),
      },
    });

    return { refreshToken, jti };
  }

  async refreshAccessToken(refreshToken: string) {
    try {
      // Verify the refresh token
      const payload = this.jwtService.verify(refreshToken, {
        secret: this.configService.get('auth.jwt.refreshSecret'),
      });

      // Check if token has been revoked
      const storedToken = await this.prisma.refreshToken.findUnique({
        where: { jti: payload.jti },
      });

      if (!storedToken || storedToken.revoked || storedToken.expiresAt < new Date()) {
        throw new AuthenticationExpiredError();
      }

      // Revoke the current refresh token (one-time use)
      await this.prisma.refreshToken.update({
        where: { jti: payload.jti },
        data: { revoked: true },
      });

      // Generate new tokens
      return this.login(payload.userId);
    } catch (_) {
      throw new AuthenticationExpiredError();
    }
  }

  async login(userId: string): Promise<TokenData> {
    const { refreshToken, jti } = await this.generateRefreshToken(userId);
    // `sid` ties the access token to its session, so revoking the session ends it at once.
    const payload: Pick<JwtDto, 'userId' | 'sid'> = { userId, sid: jti };
    const accessToken = this.jwtService.sign(payload, {
      secret: this.configService.get('auth.jwt.secret'),
      expiresIn: this.configService.get('auth.jwt.expiresIn'),
    });

    return {
      uid: userId,
      accessToken,
      refreshToken,
    };
  }

  async revokeAllRefreshTokens(userId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId },
      data: { revoked: true },
    });
  }

  /**
   * Revoke every refresh token of the user except `currentRefreshToken` (the caller's session).
   * If the current token is missing, invalid or someone else's, all of them are revoked.
   */
  async revokeOtherRefreshTokens(userId: string, currentRefreshToken?: string): Promise<void> {
    const keepJti = this.sessionIdOf(userId, currentRefreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { userId, revoked: false, ...(keepJti ? { jti: { not: keepJti } } : {}) },
      data: { revoked: true },
    });
  }

  /**
   * Log out one browser: revoke the session of `refreshToken`. If the token is missing, invalid
   * or someone else's, every session of the user is revoked instead.
   */
  async revokeSession(userId: string, refreshToken?: string): Promise<void> {
    const jti = this.sessionIdOf(userId, refreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { userId, revoked: false, ...(jti ? { jti } : {}) },
      data: { revoked: true },
    });
  }

  /** `jti` of a valid refresh token of `userId`, or undefined. */
  private sessionIdOf(userId: string, refreshToken?: string): string | undefined {
    if (!refreshToken) {
      return undefined;
    }
    try {
      const payload = this.jwtService.verify(refreshToken, {
        secret: this.configService.get('auth.jwt.refreshSecret'),
      });
      return payload.userId === userId && payload.tokenType === 'refresh' ? payload.jti : undefined;
    } catch (_) {
      // Invalid or expired.
      return undefined;
    }
  }

  async createMagicLink(email: string) {
    this.assertOpenRegistrationAllowed();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user) {
      throw new EmailAlreadyRegistered();
    }

    try {
      const result = await this.prisma.register.create({
        data: {
          email,
        },
      });
      await this.addSendMagicLinkEmailJob(result.id);
      return result;
    } catch (_) {
      throw new UnknownError();
    }
  }

  async resendMargicLink(id: string) {
    this.assertOpenRegistrationAllowed();
    const data = await this.prisma.register.findUnique({ where: { id } });
    if (!data) {
      throw new InvalidVerificationSession();
    }
    try {
      await this.addSendMagicLinkEmailJob(data.id);
      return data;
    } catch (_) {
      throw new UnknownError();
    }
  }

  async sendResetPasswordEmailBySessionId(sessionId: string) {
    const data = await this.prisma.code.findUnique({ where: { id: sessionId } });
    if (!data) {
      throw new InvalidVerificationSession();
    }
    const user = await this.prisma.user.findUnique({ where: { id: data.userId } });
    if (!user) {
      throw new AccountNotFoundError();
    }
    await this.sendResetPasswordEmail(sessionId, user.email, user);
  }

  async addSendResetPasswordEmailJob(sessionId: string) {
    await this.resetPasswordQueue.add('sendResetPasswordEmail', { sessionId });
  }

  async sendMagicLinkEmailBySessionId(sessionId: string) {
    const data = await this.prisma.register.findUnique({ where: { id: sessionId } });
    if (!data) {
      throw new InvalidVerificationSession();
    }
    await this.sendMagicLinkEmail(data.code, data.email);
  }

  async addSendMagicLinkEmailJob(sessionId: string) {
    await this.emailQueue.add('sendMagicLinkEmail', { sessionId });
  }

  async initializeProject(projectId: string) {
    await initialization(this.prisma, projectId);
  }

  async addInitializeProjectJob(projectId: string) {
    await this.initializeProjectQueue.add('initializeProject', { projectId });
  }

  /**
   * Create the account, then start the session like a password login: with MFA on, the new user
   * must enter the emailed code first (no trusted device can exist yet).
   */
  async signup(payload: SignupInput): Promise<LoginOutcome> {
    const { code, firstName, lastName, companyName, password, isInvite } = payload;

    // Non-invite signup redeems a magic-link registration code: that is open registration.
    if (!isInvite) {
      this.assertOpenRegistrationAllowed();
      await this.assertTenantBootstrapAllowed();
    }

    // Validate verification code
    const { email, projectId, role } = await this.validateSignupCode(code, isInvite);
    this.passwordService.validateNewPassword(password);

    // Hash password
    const hashedPassword = await this.passwordService.hashPassword(password);

    let userId: string;
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        // Create user and account
        const user = await this.createUser(tx, { firstName, lastName }, email, hashedPassword);
        await this.createAccount(tx, 'email', user.id, 'email', email);

        // Handle project assignment
        if (isInvite) {
          await this.teamService.assignUserToProject(tx, user.id, projectId, role);
          await this.teamService.deleteInvite(tx, code);
        } else {
          // Only reached while no Super Admin exists: this account becomes the first one.
          const project = await this.createProject(tx, companyName, user.id);
          await initialization(tx, project.id);
        }

        return user;
      });

      this.logger.log(`User ${user.id} created`);
      userId = user.id;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new EmailAlreadyRegistered();
      }
      this.logger.error('Failed to signup user', e);
      throw new UnknownError();
    }

    if (!this.accountLockService.isMfaEnabled()) {
      return { mfaRequired: false, tokens: await this.login(userId) };
    }
    // The password was just set, so it counts as checked: this sends the first code.
    const applied = await this.accountLockService.apply(userId, {
      type: 'PASSWORD_OK',
      mfaEnabled: true,
    });
    if (applied?.outcome !== 'ISSUE_MFA_CODE') {
      this.logger.error(`No MFA code issued after signup of user ${userId}: ${applied?.outcome}`);
      throw new UnknownError();
    }
    return { mfaRequired: true, mfaToken: this.signMfaChallenge(userId) };
  }

  // Add new helper methods
  private async validateSignupCode(code: string, isInvite: boolean) {
    const register = !isInvite ? await this.prisma.register.findFirst({ where: { code } }) : null;

    const invite = isInvite ? await this.teamService.getValidInviteByCode(code) : null;

    if (!register && !invite) {
      throw new InvalidVerificationSession();
    }

    return {
      email: register?.email || invite?.email,
      projectId: invite?.projectId,
      role: invite?.role,
    };
  }

  /**
   * Password login step. `trustedDeviceToken` is the "Remember this device" cookie: when it is a
   * valid remembered device of this user, no MFA code is asked (rule 12).
   */
  async emailLogin(
    email: string,
    password: string,
    inviteCode?: string,
    trustedDeviceToken?: string,
  ): Promise<LoginOutcome> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { accounts: true },
    });

    if (!user) {
      // Spend the same hashing time as a real check so response time doesn't reveal the email.
      await this.passwordService
        .validatePassword(password, await this.getDummyPasswordHash())
        .catch(() => false);
      this.logger.log(`Login refused: no account for ${email}`);
      throw new InvalidCredentialsError();
    }

    // Never accept the submitted password as a new one: users without a stored password
    // (e.g. created by a removed OAuth provider) must set one through the password-reset flow.
    const passwordValid = user.password
      ? await this.passwordService.validatePassword(password, user.password).catch(() => false)
      : false;

    // Only a correct password reaches the trusted-device check; it never skips the password.
    const mfaEnabled =
      this.accountLockService.isMfaEnabled() &&
      !(
        passwordValid &&
        (await this.accountLockService.isTrustedDevice(user.id, trustedDeviceToken))
      );
    const applied = await this.accountLockService.apply(
      user.id,
      passwordValid ? { type: 'PASSWORD_OK', mfaEnabled } : { type: 'PASSWORD_FAILED' },
    );

    if (applied?.outcome === 'ISSUE_MFA_CODE') {
      return { mfaRequired: true, mfaToken: this.signMfaChallenge(user.id, inviteCode) };
    }
    if (applied?.outcome !== 'ALLOWED') {
      this.logger.log(
        `Login refused for user ${user.id}: ${passwordValid ? 'correct' : 'wrong'} password, account ${applied?.lockState}`,
      );
      throw new InvalidCredentialsError();
    }

    return { mfaRequired: false, tokens: await this.completeLogin(user.id, inviteCode) };
  }

  /**
   * Second login step with MFA on: check the emailed code and return session tokens. With
   * `rememberDevice`, also returns a trusted-device token for the cookie (rule 12).
   */
  async verifyMfaCode(
    mfaToken: string,
    code: string,
    rememberDevice = false,
  ): Promise<{ tokens: TokenData; trustedDeviceToken?: string }> {
    const challenge = this.verifyMfaChallenge(mfaToken);
    if (!challenge || !this.accountLockService.isMfaEnabled()) {
      throw new InvalidMfaCodeError();
    }

    const applied = await this.accountLockService.apply(challenge.userId, (snapshot) => ({
      type: 'MFA_SUBMIT',
      codeMatches: this.accountLockService.mfaCodeMatches(snapshot.mfaCodeHash, code),
    }));
    if (applied?.outcome !== 'ALLOWED') {
      this.logger.log(
        `MFA code refused for user ${challenge.userId}: account ${applied?.lockState ?? 'missing'}`,
      );
      throw new InvalidMfaCodeError();
    }

    const tokens = await this.completeLogin(challenge.userId, challenge.inviteCode);
    if (!rememberDevice) {
      return { tokens };
    }
    const { token } = await this.accountLockService.trustDevice(challenge.userId);
    return { tokens, trustedDeviceToken: token };
  }

  /** "Resend code" during the MFA step. Sending a new code invalidates the previous one. */
  async resendMfaCode(mfaToken: string): Promise<Common> {
    const challenge = this.verifyMfaChallenge(mfaToken);
    if (!challenge || !this.accountLockService.isMfaEnabled()) {
      throw new MfaCodeNotSentError();
    }

    const applied = await this.accountLockService.apply(challenge.userId, { type: 'MFA_RESEND' });
    if (applied?.outcome !== 'ISSUE_MFA_CODE') {
      this.logger.log(
        `MFA code not resent for user ${challenge.userId}: account ${applied?.lockState ?? 'missing'}`,
      );
      throw new MfaCodeNotSentError();
    }
    return { success: true };
  }

  /** Side effects of a successful password login, then session tokens. */
  private async completeLogin(userId: string, inviteCode?: string): Promise<TokenData> {
    // Seeded/legacy users have no email account record yet; create it on first successful login.
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { accounts: true },
    });
    if (!user.accounts.some((account) => account.provider === 'email')) {
      await this.prisma.$transaction(async (tx) => {
        await this.createAccount(tx, 'email', user.id, 'email', user.email);
      });
    }

    if (inviteCode) {
      await this.joinProject(inviteCode, userId);
    }

    const projectCount = await this.prisma.userOnProject.count({ where: { userId } });
    if (projectCount === 0) {
      // Never hand out a tenant on login: its creator would be a Super Admin. A fresh instance
      // with no Super Admin yet is the one exception, so the first account can get in.
      if ((await countSuperAdmins(this.prisma)) > 0) {
        this.logger.log(`Login refused for user ${userId}: no tenant`);
        throw new NoTenantError();
      }
      const project = await this.createProject(this.prisma, 'Unnamed Tenant', userId);
      await initialization(this.prisma, project.id);
    }

    return this.login(userId);
  }

  private signMfaChallenge(userId: string, inviteCode?: string): string {
    return this.jwtService.sign(
      { userId, inviteCode, tokenType: MFA_CHALLENGE_TOKEN_TYPE },
      {
        secret: this.configService.get('auth.jwt.secret'),
        expiresIn: Math.floor(MFA_CODE_TTL_MS / 1000),
      },
    );
  }

  private verifyMfaChallenge(token: string): MfaChallengePayload | null {
    try {
      const payload = this.jwtService.verify<MfaChallengePayload>(token, {
        secret: this.configService.get('auth.jwt.secret'),
      });
      return payload.tokenType === MFA_CHALLENGE_TOKEN_TYPE && payload.userId ? payload : null;
    } catch (_) {
      return null;
    }
  }

  private async getDummyPasswordHash(): Promise<string> {
    this.dummyPasswordHash ??= await this.passwordService.hashPassword(
      randomBytes(16).toString('hex'),
    );
    return this.dummyPasswordHash;
  }

  async resetUserPassword(email: string): Promise<Common> {
    // Always answer the same way so the response doesn't reveal whether the email exists or
    // whether the account is locked.
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      this.logger.log(`Password reset requested for unknown email ${email}`);
      return { success: true };
    }

    const applied = await this.accountLockService.apply(user.id, { type: 'RESET_REQUESTED' });
    if (applied?.outcome !== 'SEND_RESET_EMAIL') {
      this.logger.log(
        `Password reset email not sent for user ${user.id}: account ${applied?.lockState}`,
      );
      return { success: true };
    }

    try {
      const result = await this.prisma.code.create({
        data: {
          userId: user.id,
        },
      });
      await this.addSendResetPasswordEmailJob(result.id);
      return { success: true };
    } catch (e) {
      this.logger.error(`Failed to send password reset email to user ${user.id}`, e);
      throw new UnknownError();
    }
  }

  async resetUserPasswordByCode(code: string, password: string): Promise<Common> {
    const data = await this.prisma.code.findUnique({ where: { id: code } });
    if (!data) {
      throw new InvalidVerificationSession();
    }
    this.passwordService.validateNewPassword(password);
    const hashedPassword = await this.passwordService.hashPassword(password);
    const applied = await this.accountLockService.apply(
      data.userId,
      { type: 'RESET_COMPLETED' },
      {
        onAllowed: async (tx) => {
          await tx.user.update({ data: { password: hashedPassword }, where: { id: data.userId } });
          // Reset codes are single use; any other outstanding one is void too.
          await tx.code.deleteMany({ where: { userId: data.userId } });
          // Rule 6a: no current session on an unauthenticated change, so revoke all of them.
          await tx.refreshToken.updateMany({
            where: { userId: data.userId, revoked: false },
            data: { revoked: true },
          });
        },
      },
    );

    if (applied?.outcome !== 'ALLOWED') {
      // Hard-locked (or missing) users get the same answer as an invalid reset link.
      this.logger.log(
        `Password reset refused for user ${data.userId}: account ${applied?.lockState}`,
      );
      throw new InvalidVerificationSession();
    }
    return { success: true };
  }

  /**
   * User of an access token, or null when its session was revoked (logout, password change or
   * reset) or expired. Tokens without `sid` predate session binding and are refused.
   */
  async validateAccessToken({ userId, sid }: Pick<JwtDto, 'userId' | 'sid'>): Promise<User | null> {
    if (!sid) {
      return null;
    }
    const session = await this.prisma.refreshToken.findUnique({
      where: { jti: sid },
      include: { user: true },
    });
    if (
      !session ||
      session.revoked ||
      session.userId !== userId ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      return null;
    }
    return session.user;
  }

  async validateUser(userId: string): Promise<User> {
    return await this.prisma.user.findUnique({ where: { id: userId } });
  }

  async sendMagicLinkEmail(code: string, email: string): Promise<void> {
    // The provider template hardcodes the domain and appends ((url)).
    await this.mailService.send({
      to: email,
      template: 'verifyEmail',
      personalisation: { url: `/auth/registration/${code}` },
    });
  }

  async sendResetPasswordEmail(id: string, email: string, user: PersonName): Promise<void> {
    // The provider template hardcodes the domain and appends ((url)).
    await this.mailService.send({
      to: email,
      template: 'resetPassword',
      personalisation: { ...namePersonalisation(user), url: `/auth/password-reset/${id}` },
    });
  }

  async createUser(
    tx: Prisma.TransactionClient,
    { firstName, lastName }: Pick<SignupInput, 'firstName' | 'lastName'>,
    email: string,
    password: string,
  ) {
    return await tx.user.create({
      data: {
        firstName: normalizeNamePart(firstName),
        lastName: normalizeNamePart(lastName),
        email,
        password,
      },
    });
  }

  async createAccount(
    tx: Prisma.TransactionClient,
    type: string,
    userId: string,
    provider: string,
    providerAccountId: string,
  ) {
    await tx.account.create({
      data: {
        type,
        userId,
        provider,
        providerAccountId,
      },
    });
  }

  /** New tenant with `userId` as its Super Admin: only used to bootstrap the first account. */
  async createProject(tx: Prisma.TransactionClient, name: string, userId: string) {
    return await tx.project.create({
      data: {
        ...buildTenantCreateData(name),
        users: {
          create: [{ userId, role: Role.SUPER_ADMIN, actived: true }],
        },
      },
      include: {
        environments: true,
      },
    });
  }

  /**
   * Existing account accepting an invite. Accounts belong to one tenant only, so joining moves
   * the account out of its previous tenant. A Super Admin keeps its role and only switches to
   * the invited tenant.
   */
  async joinProject(code: string, userId: string) {
    const invite = await this.teamService.getValidInviteByCode(code);
    if (!invite) {
      throw new InvalidVerificationSession();
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new AccountNotFoundError();
    }

    await this.prisma.$transaction(async (tx) => {
      if (await isSuperAdmin(tx, userId)) {
        await this.teamService.activateTenantForSuperAdmin(tx, userId, invite.projectId);
      } else {
        await this.teamService.assignUserToProject(tx, userId, invite.projectId, invite.role);
      }
      await this.teamService.deleteInvite(tx, invite.code);
    });
  }
}
