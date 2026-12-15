import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { User } from '@/users/models/user.model';
import { TeamService } from './team.service';
import { UserOnProject } from './models/useronproject.model';
import {
  CancelInviteInput,
  ChangeTeamMemberRoleInput,
  InviteTeamMemberInput,
  RemoveTeamMemberInput,
  UnlockTeamMemberInput,
  ActiveUserProjectInput,
} from './dto/member.input';
import { UserEntity } from '@/common/decorators/user.decorator';
import { Role } from '@prisma/client';
import { Logger } from '@nestjs/common';
import { Invite } from './models/invite.model';
import { Public } from '@/common/decorators/public.decorator';
import { UseGuards } from '@nestjs/common';
import { TeamGuard } from './team.guard';
import { MEMBER_ROLES, TENANT_ADMIN_ROLES, Roles } from '@/common/decorators/roles.decorator';

@Resolver()
@UseGuards(TeamGuard)
export class TeamResolver {
  private readonly logger = new Logger(TeamResolver.name);
  constructor(private teamService: TeamService) {}

  @Query(() => [Invite])
  @Roles(TENANT_ADMIN_ROLES)
  async getInvites(@Args('projectId') projectId: string) {
    return await this.teamService.getInvites(projectId);
  }

  @Query(() => [UserOnProject])
  @Roles(TENANT_ADMIN_ROLES)
  async getTeamMembers(@Args('projectId') projectId: string) {
    return this.teamService.getTeamMembers(projectId);
  }

  @Query(() => Invite)
  @Public()
  async getInvite(@Args('inviteId') inviteId: string) {
    return this.teamService.getInvite(inviteId);
  }

  @Mutation(() => Boolean)
  @Roles(TENANT_ADMIN_ROLES)
  async inviteTeamMember(@UserEntity() user: User, @Args('data') data: InviteTeamMemberInput) {
    this.logger.log(`Inviting team member: ${user.id}`);
    await this.teamService.inviteTeamMember(
      user.id,
      data.email,
      data.projectId,
      { firstName: data.firstName, lastName: data.lastName },
      data.role as Role,
    );
    return true;
  }

  @Mutation(() => Boolean)
  @Roles(TENANT_ADMIN_ROLES)
  async removeTeamMember(@UserEntity() user: User, @Args('data') data: RemoveTeamMemberInput) {
    await this.teamService.removeTeamMember(user.id, data.userId, data.projectId);
    return true;
  }

  @Mutation(() => Boolean)
  @Roles(TENANT_ADMIN_ROLES)
  async changeTeamMemberRole(
    @UserEntity() user: User,
    @Args('data') data: ChangeTeamMemberRoleInput,
  ) {
    await this.teamService.changeTeamMemberRole(user.id, data.userId, data.projectId, data.role);
    return true;
  }

  @Mutation(() => Boolean)
  @Roles(TENANT_ADMIN_ROLES)
  async unlockTeamMember(@UserEntity() user: User, @Args('data') data: UnlockTeamMemberInput) {
    await this.teamService.unlockTeamMember(user.id, data.userId, data.projectId);
    return true;
  }

  @Mutation(() => Boolean)
  @Roles(TENANT_ADMIN_ROLES)
  async cancelInvite(@UserEntity() user: User, @Args('data') data: CancelInviteInput) {
    await this.teamService.cancelInvite(user.id, data.projectId, data.inviteId);
    return true;
  }

  @Mutation(() => Boolean)
  @Roles(MEMBER_ROLES)
  async activeUserProject(@UserEntity() user: User, @Args('data') data: ActiveUserProjectInput) {
    // Always the caller: `data.userId` is kept for API compatibility but never trusted.
    await this.teamService.activeUserProject(user.id, data.projectId);
    return true;
  }
}
