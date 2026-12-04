import { Module } from '@nestjs/common';

import { AccountLockService } from './account-lock.service';

/**
 * Account lockout and MFA state. A separate module so both `AuthModule` and `TeamModule`
 * (admin unlock) can use it without importing each other.
 */
@Module({
  providers: [AccountLockService],
  exports: [AccountLockService],
})
export class AccountLockModule {}
