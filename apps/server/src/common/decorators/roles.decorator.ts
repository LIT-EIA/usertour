import { Reflector } from '@nestjs/core';

export enum RolesScopeEnum {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  CREATOR = 'CREATOR',
  VIEWER = 'VIEWER',
  USER = 'USER',
}

/** Tenant management (create, rename, license): Super Admins only. */
export const SUPER_ADMIN_ROLES = [RolesScopeEnum.SUPER_ADMIN];
/** Every setting of a tenant, its team included. */
export const TENANT_ADMIN_ROLES = [RolesScopeEnum.ADMIN, RolesScopeEnum.SUPER_ADMIN];
/** Building content and editing tenant data (themes, attributes, events, ...). */
export const EDITOR_ROLES = [RolesScopeEnum.CREATOR, ...TENANT_ADMIN_ROLES];
/** Any member of the tenant, read-only access included. */
export const MEMBER_ROLES = [RolesScopeEnum.VIEWER, ...EDITOR_ROLES];

export const Roles = Reflector.createDecorator<RolesScopeEnum[]>();
