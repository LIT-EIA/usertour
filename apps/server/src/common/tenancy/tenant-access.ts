import { Role } from '@prisma/client';

import type { Prisma, PrismaClient, UserOnProject } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

/** Membership row, or the access a Super Admin gets on a tenant they have no row in. */
export type TenantAccess = Pick<UserOnProject, 'userId' | 'projectId' | 'role'> &
  Partial<Omit<UserOnProject, 'userId' | 'projectId' | 'role'>>;

/** A Super Admin is any account with a SUPER_ADMIN membership, in whichever tenant. */
export const isSuperAdmin = async (db: Db, userId: string): Promise<boolean> => {
  if (!userId) {
    return false;
  }
  const count = await db.userOnProject.count({ where: { userId, role: Role.SUPER_ADMIN } });
  return count > 0;
};

/**
 * Role `userId` acts with in tenant `projectId`, or null without access. Super Admins act as
 * SUPER_ADMIN in every tenant that exists, even one where they have no membership row.
 */
export const getTenantAccess = async (
  db: Db,
  userId: string,
  projectId: string,
): Promise<TenantAccess | null> => {
  if (!userId || !projectId) {
    return null;
  }
  const membership = await db.userOnProject.findFirst({ where: { userId, projectId } });
  if (membership?.role === Role.SUPER_ADMIN) {
    return membership;
  }
  if (await isSuperAdmin(db, userId)) {
    const project = await db.project.findUnique({ where: { id: projectId }, select: { id: true } });
    if (!project) {
      return null;
    }
    return { ...membership, userId, projectId, role: Role.SUPER_ADMIN };
  }
  return membership;
};

/** Number of Super Admin accounts in the whole instance. */
export const countSuperAdmins = async (db: Db): Promise<number> => {
  const rows = await db.userOnProject.findMany({
    where: { role: Role.SUPER_ADMIN, userId: { not: null } },
    distinct: ['userId'],
    select: { userId: true },
  });
  return rows.length;
};
