import { NoPermissionError, ParamsError, TeamMemberLimitError } from '@/common/errors';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import type { Invite } from '@prisma/client';
import { PrismaService } from 'nestjs-prisma';
import { ConfigService } from '@nestjs/config';
import { MailService } from '@/common/mail/mail.service';
import type { MailPersonalisationMap } from '@/common/mail/mail.types';
import { formatFullName, normalizeNamePart } from '@/utils/person-name';
import type { PersonName } from '@/utils/person-name';
import type { InviteTeamMemberInput } from './dto/member.input';
import { AccountLockService } from '@/auth/account-lock/account-lock.service';
import { countSuperAdmins, getTenantAccess } from '@/common/tenancy/tenant-access';
import type { TenantAccess } from '@/common/tenancy/tenant-access';
import { canAssignRole, canManageMember } from './team-roles';

@Injectable()
export class TeamService {
  private readonly logger = new Logger(TeamService.name);
  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private accountLockService: AccountLockService,
    private mailService: MailService,
  ) {}

  async getTeamMembers(projectId: string) {
    const members = await this.prisma.userOnProject.findMany({
      where: { projectId },
      include: { user: true },
      orderBy: { createdAt: 'desc' },
    });
    // Only tenant Admins and Super Admins can list members, so exposing the lock state is safe.
    return members.map((member) => ({ ...member, userLockState: member.user?.lockState }));
  }

  /**
   * Unlock a member (rule 7): clears every lockout counter and lock, including a hard-lock.
   * TeamGuard lets tenant Admins and Super Admins in; only Super Admins unlock Super Admins.
   */
  async unlockTeamMember(actorId: string, userId: string, projectId: string) {
    const userOnProject = await this.prisma.userOnProject.findFirst({
      where: { userId, projectId },
    });
    if (!userOnProject) {
      throw new ParamsError();
    }
    await this.assertCanManage(actorId, projectId, userOnProject.role);

    await this.accountLockService.apply(userId, { type: 'ADMIN_UNLOCK' });
    this.logger.log(`User ${userId} unlocked by ${actorId} in tenant ${projectId}`);
  }

  async getInvites(projectId: string) {
    return await this.prisma.invite.findMany({
      where: { projectId, expired: false, canceled: false, deleted: false },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getInvite(inviteId: string) {
    return await this.prisma.invite.findFirst({
      where: { code: inviteId },
      include: { user: true, project: true },
    });
  }

  async cancelInvite(actorId: string, projectId: string, inviteId: string) {
    // Scoped to the guarded tenant so an Admin can only cancel its own tenant's invites.
    const invite = await this.prisma.invite.findFirst({ where: { id: inviteId, projectId } });
    if (!invite) {
      throw new ParamsError();
    }
    await this.assertCanManage(actorId, projectId, invite.role);
    return await this.prisma.invite.update({
      where: { id: invite.id },
      data: { canceled: true },
    });
  }

  /**
   * Change a member's role in `projectId`. Demoting a Super Admin also drops its other
   * memberships, since every account but a Super Admin belongs to one tenant only.
   */
  async changeTeamMemberRole(actorId: string, userId: string, projectId: string, role: Role) {
    const userOnProject = await this.prisma.userOnProject.findFirst({
      where: { userId, projectId },
    });
    if (!userOnProject) {
      throw new ParamsError();
    }
    const actor = await this.assertCanManage(actorId, projectId, userOnProject.role);
    if (!canAssignRole(actor.role, role)) {
      throw new NoPermissionError();
    }

    const isDemotingSuperAdmin =
      userOnProject.role === Role.SUPER_ADMIN && role !== Role.SUPER_ADMIN;
    if (isDemotingSuperAdmin) {
      await this.assertNotLastSuperAdmin(userId);
    }

    await this.prisma.$transaction(async (tx) => {
      if (isDemotingSuperAdmin) {
        await tx.userOnProject.deleteMany({ where: { userId, projectId: { not: projectId } } });
        await tx.userOnProject.update({ where: { id: userOnProject.id }, data: { actived: true } });
      }
      await tx.userOnProject.update({ where: { id: userOnProject.id }, data: { role } });
    });
  }

  async removeTeamMember(actorId: string, userId: string, projectId: string) {
    const userOnProject = await this.prisma.userOnProject.findFirst({
      where: { userId, projectId },
    });
    if (!userOnProject) {
      throw new ParamsError();
    }
    await this.assertCanManage(actorId, projectId, userOnProject.role);

    if (userOnProject.role === Role.SUPER_ADMIN) {
      const otherSuperAdminRows = await this.prisma.userOnProject.count({
        where: { userId, role: Role.SUPER_ADMIN, id: { not: userOnProject.id } },
      });
      if (otherSuperAdminRows === 0) {
        await this.assertNotLastSuperAdmin(userId);
      }
    }

    return await this.prisma.$transaction(async (tx) => {
      await tx.userOnProject.delete({
        where: { id: userOnProject.id },
      });
      if (userOnProject.actived) {
        const otherUserOnProject = await tx.userOnProject.findFirst({
          where: { userId },
        });
        if (otherUserOnProject) {
          await tx.userOnProject.update({
            where: { id: otherUserOnProject.id },
            data: { actived: true },
          });
        }
      }
    });
  }

  /** Actor's access to the tenant, refused unless it may manage someone holding `targetRole`. */
  private async assertCanManage(
    actorId: string,
    projectId: string,
    targetRole: Role,
  ): Promise<TenantAccess> {
    const actor = await getTenantAccess(this.prisma, actorId, projectId);
    if (!actor || !canManageMember(actor.role, targetRole)) {
      throw new NoPermissionError();
    }
    return actor;
  }

  /** The instance must keep at least one Super Admin, or no one could manage tenants. */
  private async assertNotLastSuperAdmin(userId: string): Promise<void> {
    const superAdmins = await countSuperAdmins(this.prisma);
    if (superAdmins <= 1) {
      this.logger.log(`Refused to drop the last Super Admin ${userId}`);
      throw new ParamsError('The last Super Admin cannot be removed or demoted');
    }
  }

  private async validateTeamMemberLimit(projectId: string, subscriptionId: string | undefined) {
    const isSelfHostedMode = this.configService.get('globalConfig.isSelfHostedMode');
    if (isSelfHostedMode) {
      return;
    }
    if (!subscriptionId) {
      throw new TeamMemberLimitError();
    }
    const subscription = await this.prisma.subscription.findFirst({
      where: { subscriptionId, projectId },
    });
    if (!subscription) {
      throw new TeamMemberLimitError();
    }
    const membersCount = await this.prisma.userOnProject.count({
      where: { projectId },
    });
    const inviteCount = await this.prisma.invite.count({
      where: { projectId, expired: false, canceled: false, deleted: false },
    });
    const totalCount = membersCount + inviteCount;

    // hobby plan only has 1 member
    if (subscription?.planType === 'hobby') {
      throw new TeamMemberLimitError();
    }

    // starter plan has 3 members limit
    if (subscription.planType === 'starter' && totalCount >= 3) {
      throw new TeamMemberLimitError();
    }

    // growth plan has 10 members limit
    if (subscription.planType === 'growth' && totalCount >= 10) {
      throw new TeamMemberLimitError();
    }
  }

  async inviteTeamMember(
    senderUserId: string,
    email: string,
    projectId: string,
    { firstName, lastName }: Pick<InviteTeamMemberInput, 'firstName' | 'lastName'>,
    role: Role,
  ) {
    const actor = await getTenantAccess(this.prisma, senderUserId, projectId);
    if (!canAssignRole(actor?.role, role)) {
      throw new NoPermissionError();
    }
    const sender = await this.prisma.user.findUnique({
      where: { id: senderUserId },
    });
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });

    if (!project || !sender) {
      throw new ParamsError();
    }

    // validate team member limit
    await this.validateTeamMemberLimit(projectId, project.subscriptionId);

    const invite = await this.prisma.invite.create({
      data: {
        email,
        firstName: firstName.trim(),
        lastName: normalizeNamePart(lastName) ?? '',
        role,
        projectId,
        userId: sender.id,
      },
    });

    try {
      await this.sendInviteEmail({
        code: invite.code,
        email,
        firstName: invite.firstName,
        inviterName: formatInviter(sender),
        teamName: project.name,
      });
    } catch (error) {
      // Drop the invite if the email failed; the inviter can retry.
      await this.prisma.invite.update({ where: { id: invite.id }, data: { deleted: true } });
      throw error;
    }
  }

  async sendInviteEmail({
    code,
    email,
    firstName,
    inviterName,
    teamName,
  }: Pick<Invite, 'code' | 'email' | 'firstName'> &
    Pick<MailPersonalisationMap['teamInvite'], 'inviterName' | 'teamName'>): Promise<void> {
    await this.mailService.send({
      to: email,
      template: 'teamInvite',
      personalisation: {
        firstName,
        inviterName,
        teamName,
        url: `/auth/invite/${code}`,
      },
    });
  }

  /** Switch the tenant the web app opens. Super Admins may switch to any tenant. */
  async activeUserProject(userId: string, projectId: string) {
    await this.prisma.$transaction(async (tx) => {
      const access = await getTenantAccess(tx, userId, projectId);
      if (!access) {
        throw new NoPermissionError();
      }
      if (access.role === Role.SUPER_ADMIN && !access.id) {
        await this.activateTenantForSuperAdmin(tx, userId, projectId);
        return;
      }
      await this.cancelActiveProject(tx, userId);
      await this.activeUserOnProject(tx, userId, projectId);
    });
  }

  /**
   * Make `projectId` a Super Admin's active tenant, adding a SUPER_ADMIN membership there if it
   * has none: the web app reads the active tenant from the memberships.
   */
  async activateTenantForSuperAdmin(
    tx: Prisma.TransactionClient,
    userId: string,
    projectId: string,
  ) {
    await this.cancelActiveProject(tx, userId);
    await tx.userOnProject.upsert({
      where: { projectId_userId: { projectId, userId } },
      create: { userId, projectId, role: Role.SUPER_ADMIN, actived: true },
      update: { role: Role.SUPER_ADMIN, actived: true },
    });
  }

  async activeUserOnProject(tx: Prisma.TransactionClient, userId: string, projectId: string) {
    return await tx.userOnProject.updateMany({
      where: { userId, projectId },
      data: { actived: true },
    });
  }

  /**
   * Make `userId` a member of `projectId` with `role`, as its active tenant. Every account but
   * a Super Admin belongs to one tenant only, so its other memberships are removed.
   */
  async assignUserToProject(
    tx: Prisma.TransactionClient,
    userId: string,
    projectId: string,
    role: Role,
  ) {
    if (role === Role.SUPER_ADMIN) {
      await this.cancelActiveProject(tx, userId);
    } else {
      await tx.userOnProject.deleteMany({ where: { userId, projectId: { not: projectId } } });
    }
    return await tx.userOnProject.upsert({
      where: { projectId_userId: { projectId, userId } },
      create: { userId, projectId, role, actived: true },
      update: { role, actived: true },
    });
  }

  async deleteInvite(tx: Prisma.TransactionClient, code: string) {
    return await tx.invite.updateMany({
      where: { code },
      data: { deleted: true },
    });
  }

  async cancelActiveProject(tx: Prisma.TransactionClient, userId: string) {
    return await tx.userOnProject.updateMany({
      where: { userId },
      data: { actived: false },
    });
  }

  async getValidInviteByCode(code: string) {
    return await this.prisma.invite.findFirst({
      where: { code, expired: false, canceled: false, deleted: false },
    });
  }

  /** Role the user acts with in the tenant (Super Admins included), for TeamGuard. */
  async getTenantAccess(userId: string, projectId: string) {
    return await getTenantAccess(this.prisma, userId, projectId);
  }

  async getUserOnProject(userId: string, projectId: string) {
    return await this.prisma.userOnProject.findFirst({
      where: { userId, projectId },
    });
  }
}

/** "Full Name (email)", or whichever part exists. */
const formatInviter = (sender: PersonName & { email: string | null }): string => {
  const fullName = formatFullName(sender);
  const email = sender.email ?? '';
  if (fullName && email) {
    return `${fullName} (${email})`;
  }
  return fullName || email;
};
