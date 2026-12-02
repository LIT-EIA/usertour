import { SegmentBizType, SegmentDataType } from '@/biz/models/segment.model';
import compileEmailTemplate from '@/common/email/compile-email-template';
import { initialization, initializationThemes } from '@/common/initialization/initialization';
import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { LockState, User } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'nestjs-prisma';
import { SignupInput } from './dto/signup.input';
import { Common } from './models/common.model';
import { Profile } from 'passport-google-oauth20';
import { CookieOptions, Response } from 'express';
import { TokenData } from './dto/auth.dto';
import { PasswordService } from './password.service';
import { createTransport } from 'nodemailer';
import {
  ACCESS_TOKEN_COOKIE,
  MFA_TRUST_COOKIE,
  REFRESH_TOKEN_COOKIE,
  UID_COOKIE,
} from '@/utils/cookie';
import { omit } from '@/utils/typesafe';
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
  OAuthError,
  UnknownError,
} from '@/common/errors';
import { TeamService } from '@/team/team.service';
import { RolesScopeEnum } from '@/common/decorators/roles.decorator';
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
    @InjectQueue(QUEUE_SEND_MAGIC_LINK_EMAIL) private emailQueue: Queue,
    @InjectQueue(QUEUE_SEND_RESET_PASSWORD_EMAIL) private resetPasswordQueue: Queue,
    @InjectQueue(QUEUE_INITIALIZE_PROJECT) private initializeProjectQueue: Queue,
  ) {}

  getAuthConfig(): AuthConfigItem[] {
    const items: AuthConfigItem[] = [];
    if (this.configService.get('auth.email.enabled')) {
      items.push({ provider: 'email' });
    }
    if (this.configService.get('auth.google.enabled')) {
      items.push({ provider: 'google' });
    }
    if (this.configService.get('auth.github.enabled')) {
      items.push({ provider: 'github' });
    }
    return items;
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

  async oauthValidate(
    accessToken: string,
    refreshToken: string,
    profile: Profile,
    inviteCode?: string,
  ) {
    this.logger.log(
      `oauth accessToken: ${accessToken}, refreshToken: ${refreshToken}, profile: ${JSON.stringify(
        profile,
      )}, inviteCode: ${inviteCode}`,
    );
    const { provider, id, emails, displayName, photos } = profile;

    // Check if there is an authentication account record
    const account = await this.prisma.account.findUnique({
      where: {
        provider_providerAccountId: {
          provider,
          providerAccountId: id,
        },
      },
    });

    // If there is an authentication account record and corresponding user, return directly
    if (account) {
      this.logger.log(`account found for provider ${provider}, account id: ${id}`);
      const user = await this.prisma.user.findUnique({
        where: { id: account.userId },
      });
      if (user) {
        if (!this.accountLockService.isOAuthLoginAllowed(user)) {
          throw new OAuthError();
        }
        // inviteCode is not empty, join project
        if (inviteCode) {
          await this.joinProject(inviteCode, user.id);
        }
        return user;
      }

      this.logger.log(
        `user ${account.userId} not found for provider ${provider} account id: ${id}`,
      );
    }

    // oauth profile returns no email, this is invalid
    if (emails?.length === 0) {
      this.logger.warn('emails is empty, invalid oauth');
      throw new OAuthError();
    }
    const email = emails[0].value;

    // Return user if this email has been registered
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user) {
      this.logger.log(`user ${user.id} already registered for email ${email}`);
      if (!this.accountLockService.isOAuthLoginAllowed(user)) {
        throw new OAuthError();
      }
      // inviteCode is not empty, join project
      if (inviteCode) {
        await this.joinProject(inviteCode, user.id);
      }
      return user;
    }

    // download avatar if profile photo exists
    let avatar: string;
    try {
      if (photos?.length > 0) {
        // avatar = (await this.miscService.dumpFileFromURL({ uid }, photos[0].value)).url;
      }
    } catch (e) {
      this.logger.warn(`failed to download avatar: ${e}`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          name: displayName || email,
          email,
          avatarUrl: avatar,
          emailVerified: new Date(),
        },
      });

      this.logger.log(`user created: ${newUser.id}`);

      const newAccount = await tx.account.create({
        data: {
          type: 'oauth',
          userId: newUser.id,
          provider,
          providerAccountId: id,
          accessToken: accessToken,
          refreshToken: refreshToken,
        },
      });
      this.logger.log(`new account created for ${newAccount.id}`);

      // inviteCode is not empty, join project
      if (inviteCode) {
        const invite = await this.teamService.getValidInviteByCode(inviteCode);
        if (invite) {
          await this.teamService.assignUserToProject(tx, newUser.id, invite.projectId, invite.role);
          await this.teamService.deleteInvite(tx, inviteCode);
        }
      } else {
        const project = await this.createProject(tx, 'Unnamed Project', newUser.id);
        await initialization(tx, project.id);
      }

      return newUser;
    });
  }

  private async generateRefreshToken(userId: string): Promise<string> {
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

    return refreshToken;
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
    const payload = { userId };
    const accessToken = this.jwtService.sign(payload, {
      secret: this.configService.get('auth.jwt.secret'),
      expiresIn: this.configService.get('auth.jwt.expiresIn'),
    });

    // Generate refresh token
    const refreshToken = await this.generateRefreshToken(userId);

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
    let keepJti: string | undefined;
    if (currentRefreshToken) {
      try {
        const payload = this.jwtService.verify(currentRefreshToken, {
          secret: this.configService.get('auth.jwt.refreshSecret'),
        });
        if (payload.userId === userId && payload.tokenType === 'refresh') {
          keepJti = payload.jti;
        }
      } catch (_) {
        // Invalid or expired: nothing to keep.
      }
    }

    await this.prisma.refreshToken.updateMany({
      where: { userId, revoked: false, ...(keepJti ? { jti: { not: keepJti } } : {}) },
      data: { revoked: true },
    });
  }

  async createMagicLink(email: string) {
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
    await this.sendResetPasswordEmail(sessionId, user.email, user.name);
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

  async signup(payload: SignupInput): Promise<TokenData> {
    const { code, userName, companyName, password, isInvite } = payload;

    // Validate verification code
    const { email, projectId, role } = await this.validateSignupCode(code, isInvite);

    // Hash password
    const hashedPassword = await this.passwordService.hashPassword(password);

    try {
      const user = await this.prisma.$transaction(async (tx) => {
        // Create user and account
        const user = await this.createUser(tx, userName, email, hashedPassword);
        await this.createAccount(tx, 'email', user.id, 'email', email);

        // Handle project assignment
        if (isInvite) {
          await this.teamService.assignUserToProject(tx, user.id, projectId, role);
          await this.teamService.deleteInvite(tx, code);
        } else {
          const project = await this.createProject(tx, companyName, user.id);
          await initialization(tx, project.id);
        }

        return user;
      });

      this.logger.log(`User ${user.id} created`);
      return this.login(user.id);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new EmailAlreadyRegistered();
      }
      this.logger.error('Failed to signup user', e);
      throw new UnknownError();
    }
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

    let passwordValid: boolean;
    if (user.accounts.length === 0 && user.lockState === LockState.NONE) {
      // Legacy users without an account record: create it and set the password on first login.
      await this.prisma.$transaction(async (tx) => {
        await this.createAccount(tx, 'email', user.id, 'email', user.email);
        const hashedPassword = await this.passwordService.hashPassword(password);
        await tx.user.update({ data: { password: hashedPassword }, where: { id: user.id } });
      });
      passwordValid = true;
    } else {
      passwordValid = user.password
        ? await this.passwordService.validatePassword(password, user.password).catch(() => false)
        : false;
    }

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
    const projectCount = await this.prisma.userOnProject.count({ where: { userId } });
    if (projectCount === 0) {
      const project = await this.createProject(this.prisma, 'Unnamed Project', userId);
      await initialization(this.prisma, project.id);
    }

    if (inviteCode) {
      await this.joinProject(inviteCode, userId);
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

  async validateUser(userId: string): Promise<User> {
    return await this.prisma.user.findUnique({ where: { id: userId } });
  }

  async getUserFromToken(token: string): Promise<User> {
    const { userId } = this.jwtService.decode(token);
    return await this.prisma.user.findUnique({ where: { id: userId } });
  }

  async sendEmail(data: unknown) {
    const transporter = createTransport({
      host: this.configService.get('email.host'),
      port: this.configService.get('email.port'),
      secure: true,
      auth: {
        user: this.configService.get('email.user'),
        pass: this.configService.get('email.pass'),
      },
    });
    return await transporter.sendMail(data);
  }

  async sendMagicLinkEmail(code: string, email: string) {
    const link = `${this.configService.get('app.homepageUrl')}/auth/registration/${code}`;
    const template = await compileEmailTemplate({
      fileName: 'verifyEmail.mjml',
      data: {
        name: 'test',
        url: link,
      },
    });
    return await this.sendEmail({
      from: this.configService.get('auth.email.sender'), // sender address
      to: email, // list of receivers
      subject: 'Welcome to Usertour, verify your email', // Subject line
      html: template, // html body
    });
  }

  async sendResetPasswordEmail(id: string, email: string, name: string) {
    const link = `${this.configService.get('app.homepageUrl')}/auth/password-reset/${id}`;
    const resetData = {
      name,
      url: link,
    };

    console.log('Password Reset:', resetData);
    return await this.sendEmail({
      from: this.configService.get('auth.email.sender'), // sender address
      to: email, // list of receivers
      subject: 'Set up a new password for Usertour', // Subject line
      html: resetData, // html body
    });
  }

  async createUser(tx: Prisma.TransactionClient, name: string, email: string, password: string) {
    return await tx.user.create({
      data: {
        name,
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

  async createProject(tx: Prisma.TransactionClient, name: string, userId: string) {
    return await tx.project.create({
      data: {
        name,
        users: {
          create: [{ userId, role: RolesScopeEnum.OWNER, actived: true }],
        },
        segments: {
          create: [
            {
              name: 'All Users',
              bizType: SegmentBizType.USER,
              dataType: SegmentDataType.ALL,
              data: [],
            },
            {
              name: 'All Companies',
              bizType: SegmentBizType.COMPANY,
              dataType: SegmentDataType.ALL,
              data: [],
            },
          ],
        },
        environments: {
          create: [
            {
              name: 'Production',
            },
          ],
        },
        themes: { create: [...initializationThemes] },
        localizations: {
          create: [
            {
              locale: 'en-US',
              name: 'English',
              code: 'en-US',
              isDefault: true,
            },
          ],
        },
      },
      include: {
        environments: true,
      },
    });
  }

  async joinProject(code: string, userId: string) {
    const invite = await this.teamService.getValidInviteByCode(code);
    if (!invite) {
      throw new InvalidVerificationSession();
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { projects: true },
    });
    if (!user) {
      throw new AccountNotFoundError();
    }
    const userOnProject = await this.teamService.getUserOnProject(userId, invite.projectId);
    if (userOnProject) {
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      if (user.projects.length > 0) {
        await this.teamService.cancelActiveProject(tx, userId);
      }
      await this.teamService.assignUserToProject(tx, user.id, invite.projectId, invite.role);
      await this.teamService.deleteInvite(tx, invite.code);
    });
  }
}
