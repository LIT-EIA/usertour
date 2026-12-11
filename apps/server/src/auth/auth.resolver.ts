import { Public } from '@/common/decorators/public.decorator';
import { User } from '@/users/models/user.model';
import { Args, Mutation, Parent, ResolveField, Resolver, Context, Query } from '@nestjs/graphql';
import { AuthService } from './auth.service';
import { ResetPasswordByCodeInput } from './dto/change-password.input';
import { LoginInput } from './dto/login.input';
import { ResendMfaCodeInput, VerifyMfaCodeInput } from './dto/mfa.input';
import { MagicLinkInput } from './dto/magic-link.input';
import { ResendLinkInput } from './dto/resend-link.input';
import { ResetPasswordInput } from './dto/reset-password.input';
import { SignupInput } from './dto/signup.input';
import { Auth, AuthConfigItem } from './models/auth.model';
import { Common } from './models/common.model';
import { LoginResult } from './models/login-result.model';
import { Register } from './models/register.model';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request, Response } from 'express';
import { MFA_TRUST_COOKIE, REFRESH_TOKEN_COOKIE } from '@/utils/cookie';
import { UserEntity } from '@/common/decorators/user.decorator';
import type { TokenData } from './dto/auth.dto';

@Resolver(() => Auth)
export class AuthResolver {
  private readonly logger = new Logger(AuthResolver.name);
  constructor(
    private readonly auth: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Mutation(() => Register)
  @Public()
  createMagicLink(@Args('data') data: MagicLinkInput) {
    data.email = data.email.toLowerCase();
    return this.auth.createMagicLink(data.email);
  }

  @Mutation(() => Register)
  @Public()
  resendMagicLink(@Args('data') data: ResendLinkInput) {
    return this.auth.resendMargicLink(data.id);
  }

  @Mutation(() => Common)
  @Public()
  resetUserPassword(@Args('data') data: ResetPasswordInput) {
    data.email = data.email.toLowerCase();
    return this.auth.resetUserPassword(data.email);
  }

  @Mutation(() => Common)
  @Public()
  resetUserPasswordByCode(@Args('data') data: ResetPasswordByCodeInput) {
    return this.auth.resetUserPasswordByCode(data.code, data.password);
  }

  @Mutation(() => Auth)
  @Public()
  async signup(@Args('data') data: SignupInput, @Context() context: { res: Response }) {
    const tokens = await this.auth.signup(data);
    this.auth.setAuthCookie(context.res, tokens);

    return {
      ...tokens,
      redirectUrl: this.configService.get('auth.redirectUrl'),
    };
  }

  @Mutation(() => LoginResult)
  @Public()
  async login(
    @Args('data') { email, password, inviteCode }: LoginInput,
    @Context() context: { req: Request; res: Response },
  ): Promise<LoginResult> {
    const outcome = await this.auth.emailLogin(
      email.toLowerCase(),
      password,
      inviteCode,
      context.req.cookies?.[MFA_TRUST_COOKIE],
    );
    // `in` narrows the union even without strictNullChecks.
    if (!('tokens' in outcome)) {
      this.logger.log(`Password OK, MFA code required for email: ${email}`);
      return { mfaRequired: true, mfaToken: outcome.mfaToken };
    }
    this.logger.log(`Login successful for email: ${email}`);
    return this.startSession(context.res, outcome.tokens);
  }

  @Mutation(() => LoginResult)
  @Public()
  async verifyMfaCode(
    @Args('data') { mfaToken, code, rememberDevice }: VerifyMfaCodeInput,
    @Context() context: { res: Response },
  ): Promise<LoginResult> {
    const { tokens, trustedDeviceToken } = await this.auth.verifyMfaCode(
      mfaToken,
      code,
      rememberDevice,
    );
    this.logger.log(`Login with MFA successful for user: ${tokens.uid}`);
    if (trustedDeviceToken) {
      this.auth.setMfaTrustCookie(context.res, trustedDeviceToken);
    }
    return this.startSession(context.res, tokens);
  }

  @Mutation(() => Common)
  @Public()
  resendMfaCode(@Args('data') { mfaToken }: ResendMfaCodeInput) {
    return this.auth.resendMfaCode(mfaToken);
  }

  private startSession(res: Response, tokens: TokenData): LoginResult {
    this.auth.setAuthCookie(res, tokens);
    return {
      mfaRequired: false,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      redirectUrl: this.configService.get('auth.redirectUrl'),
    };
  }

  @Query(() => [AuthConfigItem])
  @Public()
  async getAuthConfig() {
    return this.auth.getAuthConfig();
  }

  @Mutation(() => Boolean)
  async logout(@UserEntity() user: User, @Context() context: { req: Request; res: Response }) {
    this.logger.log(`Logging out user: ${user.id}`);
    // Only this browser: other sessions stay open.
    await this.auth.revokeSession(user.id, context.req.cookies?.[REFRESH_TOKEN_COOKIE]);
    this.auth.clearAuthCookie(context.res);
    this.logger.log(`Successfully logged out user: ${user.id}`);
    return true;
  }

  @ResolveField('user', () => User)
  async user(@Parent() auth: Auth) {
    return await this.auth.getUserFromToken(auth.accessToken);
  }
}
