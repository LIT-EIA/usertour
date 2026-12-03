import { Module } from '@nestjs/common';
import { TeamResolver } from './team.resolver';
import { TeamService } from './team.service';
import { TeamGuard } from './team.guard';
import { InviteResolver } from './invite.resolver';
import { AccountLockModule } from '@/auth/account-lock/account-lock.module';

@Module({
  imports: [AccountLockModule],
  providers: [TeamResolver, InviteResolver, TeamService, TeamGuard],
  exports: [TeamService],
})
export class TeamModule {}
