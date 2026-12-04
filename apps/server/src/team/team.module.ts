import { Module } from '@nestjs/common';
import { MailModule } from '@/common/mail/mail.module';
import { TeamResolver } from './team.resolver';
import { TeamService } from './team.service';
import { TeamGuard } from './team.guard';
import { InviteResolver } from './invite.resolver';

@Module({
  imports: [MailModule],
  providers: [TeamResolver, InviteResolver, TeamService, TeamGuard],
  exports: [TeamService],
})
export class TeamModule {}
