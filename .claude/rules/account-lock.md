---
paths:
  - "apps/server/src/auth/**"
  - "apps/server/src/team/**"
---
# Account lockout and MFA

- Rules live in the pure state machine `apps/server/src/auth/account-lock/account-lock.state.ts` (`transition()`), tested in `account-lock.state.spec.ts`. `AccountLockService` applies a transition with compare-and-swap and sends the MFA code email. The "rule N" comments refer to `docs/specs/account-lockout-mfa.md`, which isn't in the repo.
- `LockState` (Prisma enum, mirrored in `packages/shared/types` `TeamMemberLockState` and in i18n `settings.team.lockStates`):
  - `SOFT`: too many wrong passwords.
  - `MFA_SOFT`: too many wrong MFA codes. The current code is invalidated.
  - `MFA_REQUEST`: too many MFA codes requested, or the last allowed code expired. Blocks new codes (resend and password login) but **still accepts the last code sent until it expires**, and the right code lifts the lock. Keep it separate from `MFA_SOFT`.
  - `HARD`: too many reset requests; only an Owner unlock clears it.
- A new `LockState` value needs a Prisma migration (`ALTER TYPE "LockState" ADD VALUE`), `prisma generate` (which also updates `prisma/dbml/schema.dbml`), `src/schema.graphql`, the shared type enum, and both i18n files.
