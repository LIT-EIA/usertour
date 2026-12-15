---
paths:
  - "apps/server/src/auth/**"
  - "apps/server/src/team/**"
  - "apps/server/src/users/**"
---
# Account lockout and MFA

- Rules live in the pure state machine `apps/server/src/auth/account-lock/account-lock.state.ts` (`transition()`), tested in `account-lock.state.spec.ts`. `AccountLockService` applies a transition with compare-and-swap and sends the MFA code email. The "rule N" comments refer to `docs/specs/account-lockout-mfa.md`, which isn't in the repo.
- `LockState` (Prisma enum, mirrored in `packages/shared/types` `TeamMemberLockState` and in i18n `settings.team.lockStates`):
  - `SOFT`: too many wrong passwords.
  - `MFA_SOFT`: too many wrong MFA codes. The current code is invalidated.
  - `MFA_REQUEST`: too many MFA codes requested, or the last allowed code expired. Blocks new codes (resend and password login) but **still accepts the last code sent until it expires**, and the right code lifts the lock. Keep it separate from `MFA_SOFT`.
  - `HARD`: too many reset requests; only an unlock by a tenant Admin or Super Admin clears it.
- A new `LockState` value needs a Prisma migration (`ALTER TYPE "LockState" ADD VALUE`), `prisma generate` (which also updates `prisma/dbml/schema.dbml`), `src/schema.graphql`, the shared type enum, and both i18n files.

## Sessions (access/refresh tokens)
- Every way into a session goes through MFA when it's on: `emailLogin` and `signup` both return a `LoginOutcome`. `signup` (invite or bootstrap) applies `PASSWORD_OK` with `mfaEnabled: true` to send the first code and returns `mfaToken`. Never call `login()` directly from a new entry point. The web shows `MfaCodeStep` (`apps/web/src/pages/authentication/components/mfa-code-step.tsx`) on sign-in and sign-up.
- A session is a `RefreshToken` row. `AuthService.login()` creates it and signs an access token carrying `sid` = its `jti`. `JwtStrategy` → `AuthService.validateAccessToken()` refuses the token (E0011, web redirects to sign-in) once that row is revoked or expired, or if `sid` is missing.
- Access tokens last `JWT_EXPIRATION_TIME` (24h), and the web app never calls `refreshAccessToken`. So revoking refresh tokens only ends other browsers' sessions because of this `sid` check. Don't remove it.
- Password change keeps the caller's session (`revokeOtherRefreshTokens`, using the refresh cookie); reset by code revokes all sessions; logout revokes only the current one (`revokeSession`).
- Unit-testing `AuthService` needs `jest.mock('@/common/initialization/initialization', () => ({}))`, because it imports the ESM-only `@usertour/types`, which Jest can't parse. (No `AuthService` spec exists in the repo yet.)
