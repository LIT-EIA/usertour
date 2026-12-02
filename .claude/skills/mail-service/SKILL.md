---
name: mail-service
description: How the server sends transactional email (verify email, reset password, team invite) through the mail provider's notification API with provider-side templates. Use when asked to send a new email, add or change an email template, debug emails not arriving, or change MAIL_SERVICE_* config.
---
# Mail service

## Where it lives
- `apps/server/src/common/mail/`: `MailModule` (imports `HttpModule`), `MailService`, `mail.types.ts`.
- Config: `mail.*` in `src/common/configs/config.ts` + `config.interface.ts` (no schema validator; the interface is the schema).
- Env: `MAIL_SERVICE_ENABLED`, `MAIL_SERVICE_PRINT_ENABLED`, `MAIL_SERVICE_URL`, `MAIL_SERVICE_API_KEY`, `MAIL_SERVICE_TEMPLATE_<NAME>` in all four `.env.example*` files (root and `apps/server/`).
- Errors: `MailServiceConfigError` (E0020), `MailSendError` (E0021) in `src/common/errors/errors.ts`.

## How it works
- Templates live on the provider; the app only stores template IDs. No local rendering (the old nodemailer/MJML path and `dist/email-templates` were removed; `src/email-templates/*.mjml` are kept only as reference copies).
- `MailService.send({ to, template, personalisation })` POSTs `{ email_address, template_id, personalisation }` to `MAIL_SERVICE_URL` with header `Authorization: ApiKey-v1 <key>`, 10 s timeout.
- `MailPersonalisationMap` in `mail.types.ts` types each template's fields; provider templates must use exactly those placeholders.
- Disabled (`MAIL_SERVICE_ENABLED!=true`): logs a "skipped" line and resolves without calling the API.
- `MAIL_SERVICE_PRINT_ENABLED=true` (`mail.printEnabled`) logs recipient, template and personalisation for every send, enabled or not. Useful in dev to grab verify/reset/invite links; keep it off in production (personal data, one-time links).
- Name fields: the recipient gets only `firstName` (empty string if missing), via `namePersonalisation()` in `src/utils/person-name.ts`. Never send the recipient's last name or full name. The one exception is `teamInvite.inviterName`: `"First Last (email)"`, or just the email when the inviter has no name.
- Callers: `AuthService.sendMagicLinkEmail` (`verifyEmail`), `AuthService.sendResetPasswordEmail` (`resetPassword`), both run inside BullMQ workers (`auth.processor.ts`); `TeamService.inviteTeamMember` → `sendInviteEmail` (`teamInvite`), sent inline; on failure the invite is marked deleted and the error rethrown.
- Workers rethrow so BullMQ retries (`EMAIL_JOB_OPTIONS` in `common/mail/mail.constants.ts`: 5 attempts, exponential backoff). Config errors, missing session/user become `UnrecoverableError` (no retry).

## Adding a new email
1. Add the template name + fields to `MailPersonalisationMap`.
2. Add `templates.<name>` to `config.ts` from a new `MAIL_SERVICE_TEMPLATE_<NAME>` env var (the interface picks it up via `Record<MailTemplate, string>`).
3. Add the env var (empty) to the four `.env.example*` files.
4. Inject `MailService` (import `MailModule` in the feature module) and call `send`.
5. Create the template on the provider side and set the ID in the deployment env.

## Verify
- `cd apps/server && npx jest src/common/mail src/auth` (mocked HTTP).
- Locally with `MAIL_SERVICE_ENABLED=false` and `MAIL_SERVICE_PRINT_ENABLED=true`, trigger the flow and look for `Email data: {...}` and `Mail service disabled; skipped sending ...` in the server log.

## Gotchas
- Never log the raw `AxiosError`: its `config.headers` contains the API key. Use `describeProviderError` style summaries and throw a fresh `MailSendError`.
- Network failures have no `error.response`; don't dereference it.
- `User.firstName`/`lastName` are nullable; personalisation values must be strings (use `namePersonalisation()`), or Notify-style providers reject the request.
