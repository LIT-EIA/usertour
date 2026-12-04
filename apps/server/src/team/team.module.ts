import { Module } from '@nestjs/common';
import { MailModule } from '@/common/mail/mail.module';
import { TeamResolver } from './team.resolver';
import { TeamService } from './team.service';
import { TeamGuard } from './team.guard';
import { InviteResolver } from './invite.resolver';
import { AccountLockModule } from '@/auth/account-lock/account-lock.module';

@Module({
  imports: [AccountLockModule],
  imports: [MailModule],
  providers: [TeamResolver, InviteResolver, TeamService, TeamGuard],
  exports: [TeamService],
})
export class TeamModule {}
