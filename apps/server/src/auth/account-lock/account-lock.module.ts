import { Module } from '@nestjs/common';

import { MailModule } from '@/common/mail/mail.module';

import { AccountLockService } from './account-lock.service';

/**
 * Account lockout and MFA state. A separate module so both `AuthModule` and `TeamModule`
 * (admin unlock) can use it without importing each other.
 */
@Module({
  imports: [MailModule],
  providers: [AccountLockService],
  exports: [AccountLockService],
})
export class AccountLockModule {}
