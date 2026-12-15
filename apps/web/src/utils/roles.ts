import { ASSIGNABLE_TEAM_MEMBER_ROLES, TeamMemberRole } from '@usertour/types';

/** Tenant settings, team included. */
export const TENANT_ADMIN_ROLES: readonly TeamMemberRole[] = [
  TeamMemberRole.ADMIN,
  TeamMemberRole.SUPER_ADMIN,
];

/** Every member of the tenant. */
export const MEMBER_ROLES: readonly TeamMemberRole[] = [
  TeamMemberRole.VIEWER,
  TeamMemberRole.CREATOR,
  ...TENANT_ADMIN_ROLES,
];

const ROLE_LABEL_KEYS: Record<TeamMemberRole, string> = {
  [TeamMemberRole.SUPER_ADMIN]: 'settings.team.roles.superAdmin',
  [TeamMemberRole.ADMIN]: 'settings.team.roles.admin',
  [TeamMemberRole.CREATOR]: 'settings.team.roles.creator',
  [TeamMemberRole.VIEWER]: 'settings.team.roles.viewer',
};

/** i18n key of a role's label, or undefined for an unknown role. */
export const getRoleLabelKey = (role: string | undefined | null): string | undefined =>
  role ? ROLE_LABEL_KEYS[role as TeamMemberRole] : undefined;

export const isTeamMemberRole = (role: unknown): role is TeamMemberRole =>
  typeof role === 'string' && role in ROLE_LABEL_KEYS;

/** Roles the current user may give in an invite or role change (the server enforces it too). */
export const getAssignableRoles = (role: string | undefined | null): readonly TeamMemberRole[] =>
  isTeamMemberRole(role) ? ASSIGNABLE_TEAM_MEMBER_ROLES[role] : [];

/** Whether the current user may act on a member holding `targetRole`. */
export const canManageMember = (
  role: string | undefined | null,
  targetRole: string | undefined | null,
): boolean => {
  if (role === TeamMemberRole.SUPER_ADMIN) {
    return true;
  }
  return role === TeamMemberRole.ADMIN && targetRole !== TeamMemberRole.SUPER_ADMIN;
};
