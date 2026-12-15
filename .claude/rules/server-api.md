---
paths:
  - "apps/server/**"
---
# Server (NestJS + GraphQL)

Entry: `apps/server/src/main.ts` (bootstrap), `app.module.ts` (root module), `app.resolver.ts`, `app.controller.ts`, `gql-config.service.ts`.

Modules in `apps/server/src/`:
- Business: `auth` (JWT, strategies, guards), `users`, `projects` (= tenants; roles and access in `.claude/rules/tenancy-roles.md`), `content`, `team`, `biz`, `analytics`, `subscription`, `integration`
- Config: `environments`, `themes`, `attributes`, `localizations`, `events`
- Infrastructure: `web-socket`, `utilities`, `utils`, `common`, `adapters`, `openapi` (REST + OpenAPI docs), `common/mail` (transactional email via provider API; see the `mail-service` skill). `email-templates/*.mjml` are unused reference copies; email is no longer rendered locally.

Conventions:
- Each feature is a Nest module with resolvers, services, guards, and DTOs. Use DI, and guards for authorization.
- Validate input with DTOs; handle errors explicitly. Document with GraphQL schema / OpenAPI.
- Real-time features go through `web-socket`.

Gotchas:
- `schema.graphql` is generated at startup from the code-first models (`autoSchemaFile` in `gql-config.service.ts`). The path is resolved from the server package root, so it's always `apps/server/src/schema.graphql`, whatever directory the server starts from. Commit it with the model change that caused the diff. Biome ignores it (`biome.json`), so `pnpm check:fix` leaves it alone.
- The `@nestjs/graphql` CLI plugin listed in `nest-cli.json` is **not applied** by a clean `nest build` (verified 2026-11-23: no `_GRAPHQL_METADATA_FACTORY` in `dist/`). The plugin loads TypeScript 5.1.6 from its own dependencies, while the build uses another version (server 4.9.5, CLI 5.3.3), and the plugin silently skips AST nodes from a different TypeScript instance. As a result, an optional property with an explicit `@Field(() => X)` stays non-nullable (`X!`). The committed schema matches this clean-build output. A `dist` built with the plugin working makes 8 fields nullable (`Attribute.description`, `BizModel.membership`, `BizUser.membership`, `Common.count`, `CopyThemeInput.name`, `CreateAttributeInput.description`, `Environment.launcherFocusTrap`, `User.projects`). If those diffs appear, discard them unless you're fixing the plugin on purpose, which changes the API.
- `apps/server/tsconfig.json` sets `strict: false` and `types: ["node", "jest"]` explicitly and has no `baseUrl`. It must type-check under both the project's TS 4.9.5 and editors' bundled TS 6+ (VS Code/code-server), where `strict` defaults to true, `types` defaults to `[]` (no Jest globals), and `baseUrl` is a deprecation error. Don't re-add `baseUrl` or `ignoreDeprecations` (4.9.5 rejects the latter); `nest build` still rewrites `@/` imports without `baseUrl`.

Logs and emails in dev:
- Logs are pino (`nestjs-pino`, set up in `app.module.ts`): JSON when `NODE_ENV=production`, which the dev container's shell exports. To read them, pipe through pino-pretty: `node dist/main | npx pino-pretty -t -i pid,hostname`.
- Email links (invite, password reset, magic link) only appear in logs with `MAIL_SERVICE_PRINT_ENABLED=true`: `MailService` then logs `Email data: {...}` with the relative `url` (e.g. `/auth/invite/<code>`; prepend the web app origin). It contains personal data: dev only.

Person names (users and invites):
- Stored as `firstName` / `lastName` (`User`: both nullable; `Invite`: `firstName` required, `lastName` defaults to `''`). There is no `name` column.
- GraphQL still exposes a read-only `name` (full name) on `User` and `Invite`, resolved in `UsersResolver` / `InviteResolver` via `formatFullName()`. Display code uses it; inputs take `firstName` + optional `lastName`.
- Helpers in `src/utils/person-name.ts`: `formatFullName`, `normalizeNamePart` (trim, blank → null), `namePersonalisation` (email fields). Existing full names were split once, at the first whitespace run, by the SQL in migration `20261120120000_split_person_names`.
- Web forms use `PersonNameFields` + `createPersonNameSchema(t)` from `apps/web/src/components/molecules/person-name-fields.tsx`.
- The web app reads `@usertour/types` (`packages/shared/types`) from its built `dist`: after changing a type there, run `pnpm --filter @usertour/types build` or the web typecheck won't see it.
