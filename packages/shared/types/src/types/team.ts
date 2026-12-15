export type TeamMember = {
  inviteId?: string;
  userId?: string;
  name: string;
  email: string;
  role: TeamMemberRole;
  createdAt: string;
  isInvite?: boolean;
  logo?: string;
  /** Account lockout state; only set for members (not invites). */
  lockState?: TeamMemberLockState;
};

export enum TeamMemberLockState {
  NONE = 'NONE',
  SOFT = 'SOFT',
  MFA_SOFT = 'MFA_SOFT',
  MFA_REQUEST = 'MFA_REQUEST',
  HARD = 'HARD',
}

/**
 * SUPER_ADMIN: every tenant, manages tenants. ADMIN: everything in its own tenant, team included.
 * CREATOR: builds content in its tenant. VIEWER: read-only.
 */
export enum TeamMemberRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  CREATOR = 'CREATOR',
  VIEWER = 'VIEWER',
}

/** Roles each role may give through an invite or a role change (mirrors the server). */
export const ASSIGNABLE_TEAM_MEMBER_ROLES: Readonly<
  Record<TeamMemberRole, readonly TeamMemberRole[]>
> = {
  [TeamMemberRole.SUPER_ADMIN]: [
    TeamMemberRole.SUPER_ADMIN,
    TeamMemberRole.ADMIN,
    TeamMemberRole.CREATOR,
    TeamMemberRole.VIEWER,
  ],
  [TeamMemberRole.ADMIN]: [TeamMemberRole.ADMIN, TeamMemberRole.CREATOR],
  [TeamMemberRole.CREATOR]: [],
  [TeamMemberRole.VIEWER]: [],
};
