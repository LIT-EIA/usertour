import { Role } from '@prisma/client';

/** Roles each actor may give through an invite or a role change. Only Super Admins make Super Admins. */
const ASSIGNABLE_ROLES: Partial<Record<Role, readonly Role[]>> = {
  [Role.SUPER_ADMIN]: [Role.SUPER_ADMIN, Role.ADMIN, Role.CREATOR, Role.VIEWER],
  [Role.ADMIN]: [Role.ADMIN, Role.CREATOR],
};

export const getAssignableRoles = (actorRole: Role | null | undefined): readonly Role[] =>
  (actorRole && ASSIGNABLE_ROLES[actorRole]) || [];

export const canAssignRole = (actorRole: Role | null | undefined, role: Role): boolean =>
  getAssignableRoles(actorRole).includes(role);

/** Whether the actor may remove, unlock, re-role or uninvite someone holding `targetRole`. */
export const canManageMember = (actorRole: Role | null | undefined, targetRole: Role): boolean => {
  if (actorRole === Role.SUPER_ADMIN) {
    return true;
  }
  return actorRole === Role.ADMIN && targetRole !== Role.SUPER_ADMIN;
};
