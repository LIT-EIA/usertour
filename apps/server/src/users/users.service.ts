import { AccountLockService } from '@/auth/account-lock/account-lock.service';
import { AuthService } from '@/auth/auth.service';
import { PasswordService } from '@/auth/password.service';
import { Injectable } from '@nestjs/common';
import { PrismaService } from 'nestjs-prisma';
import { ChangeEmailInput } from './dto/change-email.input';
import { ChangePasswordInput } from './dto/change-password.input';
import { UpdateUserInput } from './dto/update-user.input';
import { PasswordIncorrect } from '@/common/errors';
import { normalizeNamePart } from '@/utils/person-name';

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private passwordService: PasswordService,
    private authService: AuthService,
    private accountLockService: AccountLockService,
  ) {}

  updateUser(userId: string, { firstName, lastName, avatarUrl }: UpdateUserInput) {
    return this.prisma.user.update({
      data: {
        firstName: normalizeNamePart(firstName),
        // Omitted lastName leaves it unchanged; an empty one clears it.
        lastName: lastName === undefined ? undefined : normalizeNamePart(lastName),
        avatarUrl,
      },
      where: {
        id: userId,
      },
    });
  }

  /**
   * Check if the user is an OAuth user
   * @param userId - The user ID
   * @returns True if the user is an OAuth user, false otherwise
   */
  async isOAuthUser(userId: string): Promise<boolean> {
    const user = await this.prisma.account.findFirst({
      where: { userId, type: 'oauth' },
    });

    return !!user;
  }

  /**
   * Change the password of the signed-in user. Every other session is revoked; the caller's
   * session (its refresh token) is kept.
   */
  async changePassword(
    userId: string,
    userPassword: string,
    changePassword: ChangePasswordInput,
    currentRefreshToken?: string,
  ) {
    const passwordValid = await this.passwordService.validatePassword(
      changePassword.oldPassword,
      userPassword,
    );

    if (!passwordValid) {
      throw new PasswordIncorrect();
    }

    const hashedPassword = await this.passwordService.hashPassword(changePassword.newPassword);

    const user = await this.prisma.user.update({
      data: {
        password: hashedPassword,
      },
      where: { id: userId },
    });
    await this.authService.revokeOtherRefreshTokens(userId, currentRefreshToken);
    // Rule 12: a new password means every browser must pass the MFA code again.
    await this.accountLockService.forgetTrustedDevices(userId);
    return user;
  }

  async changeEmail(userId: string, userPassword: string, input: ChangeEmailInput) {
    const passwordValid = await this.passwordService.validatePassword(input.password, userPassword);

    if (!passwordValid) {
      throw new PasswordIncorrect();
    }

    return this.prisma.user.update({
      data: {
        email: input.email,
      },
      where: { id: userId },
    });
  }
}
