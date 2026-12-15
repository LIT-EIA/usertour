---
paths:
  - "apps/server/src/**"
  - "apps/server/prisma/**"
  - "apps/web/src/**"
  - "packages/shared/types/**"
---
# Tenants and roles

A **tenant** is the `Project` model. Code, GraphQL and DB keep the name `Project`/`projectId`; only UI text says "tenant"/"locataire" (i18n).

## Roles (`Role` Prisma enum, mirrored in `RolesScopeEnum` and `@usertour/types` `TeamMemberRole`)
- `SUPER_ADMIN` (was `OWNER`): acts as SUPER_ADMIN in **every** tenant; only role that creates/renames/licenses tenants (`listTenants`, `createTenant`, `updateProjectName`, license). The web manages tenants only in Settings → Tenants (create, rename, open); there is no per-tenant settings page.
- `ADMIN` (new): every setting of its own tenant, team included.
- `CREATOR` (was `ADMIN`): content and tenant data (themes, attributes, events...).
- `VIEWER`: read-only. `USER`: unused.
- Migration `20261215120000_tenant_roles` renamed the enum values in place (existing Owners → Super Admins, Admins → Creators).

## Where access is decided
- `@Roles(...)` takes the groups in `common/decorators/roles.decorator.ts`: `SUPER_ADMIN_ROLES`, `TENANT_ADMIN_ROLES`, `EDITOR_ROLES`, `MEMBER_ROLES`. Don't list roles inline.
- Every guard gets the caller's role from `getTenantAccess()` (`common/tenancy/tenant-access.ts`), through `ProjectsService.getUserProject` or `TeamService.getTenantAccess`. A user is a Super Admin if **any** membership row is `SUPER_ADMIN`; they then get a synthetic SUPER_ADMIN access to tenants with no row. Don't query `userOnProject` directly for authorization.
- Non-tenant operations (`listTenants`, `createTenant`) use `SuperAdminGuard`.
- Who may assign or manage whom: `team/team-roles.ts` (Super Admin: any role; Admin: Admin or Creator only, never touches Super Admins). The same table is duplicated in `@usertour/types` `ASSIGNABLE_TEAM_MEMBER_ROLES` and `apps/web/src/utils/roles.ts`; change all three together.
- The instance must keep one Super Admin: `TeamService.assertNotLastSuperAdmin`.

## One tenant per account
- Every account but a Super Admin has exactly one `UserOnProject`. `TeamService.assignUserToProject` deletes the others; joining by invite moves the account.
- A Super Admin switching tenant (`activeUserProject`) gets a SUPER_ADMIN row upserted there, because the web app reads the active tenant from `me.projects[].actived`. `UsersResolver.projects` also lists every other tenant as an inactive synthetic entry (id `super-admin:<projectId>`).
- Open self-registration and the "no tenant → create one" login fallback only bootstrap an instance with **no** Super Admin yet (that account becomes it). Otherwise signup gives `InviteOnlyError` and login `NoTenantError` (E0027). Never create a tenant with its creator as `SUPER_ADMIN` elsewhere.

## Tenant data isolation
- Themes: `ContentGuard` refuses a content mutation whose `themeId` / `steps[].themeId` belongs to another tenant (`ProjectsService.areThemesInTenant`).
- SDK allowed URLs: `Environment.allowedUrls` holds normalized origins (`environments/allowed-urls.ts`). `WebSocketAuthGuard` checks the socket handshake `Origin` (else `Referer`) on every message; an empty list allows any origin.

## Feature flag
- `HIDE_COMPANIES` (server env, default true) → `globalConfig.hideCompanies`. The web hides the Companies nav, redirects `requiresCompanies` routes, and drops company chips in the users list. Server company APIs stay on.
