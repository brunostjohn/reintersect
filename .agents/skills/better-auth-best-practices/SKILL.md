---
name: better-auth-best-practices
description: Reintersect's Better Auth integration conventions for server configuration, hooks, Prisma generation, sessions, API keys, and Zero-backed dashboard reads. Use for changes to auth, Better Auth plugins, API-key management, or authentication persistence.
---

# Better Auth at Reintersect

This is a repository-specific overlay, not a generic installation guide. Start with the current
implementation in `apps/backend/src/auth/better-auth.ts`, the auth helpers beside it, and the
versions pinned in `pnpm-workspace.yaml`.

For browser or live-service validation, use `pnpm stack start` and obtain the exact dashboard/API
origins from `pnpm stack urls --json`. Never test auth against fixed localhost ports, unscoped
Portless aliases, or another worktree's cookie domain.

## Dependency and schema policy

- Use the catalog-pinned `better-auth`, `@better-auth/*`, and CLI versions. Never run `@latest` or
  introduce an independently versioned plugin.
- The server's Better Auth base path is `/auth`.
- The Prisma adapter is configured in `apps/backend/src/auth/better-auth.ts`; Redis-backed
  `secondaryStorage` owns the configured secondary state.
- Generate auth schema through the database package:

```sh
pnpm --filter @reintersect/database auth:generate
```

- Inspect generated Prisma changes before accepting them. Do not run migrations, resets, or schema
  pushes unless the task authorizes that database mutation.
- Plugin changes require reviewing generated auth schema, hooks, client plugins, route behavior,
  and current session storage together.

## Effect at callback boundaries

Better Auth requires Promise callbacks. Keep the callback thin: build a named Effect workflow,
provide the application runtime once, and return the resulting Promise. Inside the workflow use
Effect services, `Config`, `Clock`, strict Schema decoding, and tagged failures.

Do not raw-dog database or Redis Promises in otherwise Effect-owned auth logic. Do not catch every
failure and return success. Translate expected failures to `APIError` at the Better Auth boundary;
log and sanitize unexpected defects without exposing private causes.

## API-key contract

The canonical metadata schema is owned by `packages/effect/src/schema/apiKey.ts`:

```ts
Schema.Struct({
  access: Schema.Literal("read", "readWrite"),
  memberId: Cuid2Schema,
});
```

Rules:

- Access values are exactly lowercase `read` and camel-case `readWrite`.
- Never add uppercase aliases, permissive decoders, migrations for speculative formats, or silent
  fallback from malformed metadata.
- Derive `memberId`, user ownership, and workspace scope from the authenticated session. Never
  trust caller-submitted ownership, prefix, permissions, or workspace identifiers.
- Creating a key requires an active member in the current paid workspace.
- New keys use the `rei_` prefix and the approved expiration choices enforced by the current hooks.
- Keys are immutable after creation and are never physically removed: the before hook refuses
  Better Auth's `/api-key/delete`. Revocation sets `enabled: false`. "Delete key" in settings is a
  soft delete through the Zero mutator `apiKey.softDelete`, allowed only for the member's own
  revoked or expired keys (`apiKeyLifecycle` in `@reintersect/effect/schema`, the rule the
  dashboard status uses); it sets `deletedAt`, `deletedByMemberId` and `enabled: false`, and
  `developer.apiKeys` leaves those rows out. Nothing ever rewrites a key's scope.
- Read authorization accepts `read` and `readWrite`. Write authorization requires exact
  `readWrite`.
- Reveal the raw secret only in the creation response. Never persist it in frontend state longer
  than the reveal flow requires, and never log, trace, or expose it again.

The server-side hook in `apps/backend/src/auth/apiKeyHooks.ts` is the enforcement boundary. UI
validation improves ergonomics but is not authorization.

## Dashboard reads

The dashboard reads the existing Better Auth `apikey` table through Zero, not a customer HTTP
endpoint or a trigger-maintained duplicate model.

- `packages/zero/src/queries/developer.ts` scopes rows by `ctx.userId`.
- The dashboard strictly decodes `{ access, memberId }` from the stored metadata string and filters
  the active member.
- The UI derives a separate display model containing only name, masked prefix/start, canonical
  access, status, and timestamps.
- Never spread raw synchronized rows into UI props or log/forward the stored key/hash, raw metadata,
  permissions, counters, or rate-limit internals.
- Key creation and revocation remain session-authenticated Better Auth operations; soft deletion
  is a member-scoped Zero mutation, and listing remains a reactive Zero query.

Whenever API-key columns or metadata change, update and test the Prisma model, generated Zero
schema, query scope, strict dashboard derivation, types, and UI together.

## Sessions and plugins

- Preserve the existing cookie, origin, desktop/mobile, and environment behavior unless the task
  explicitly changes it.
- Import plugins from the paths already used by the repository and configure their client plugin
  where required.
- Never disable CSRF or origin checks as a debugging shortcut.
- Do not put secrets or full auth objects in logs or span attributes. Use safe user, member,
  workspace, session, and key IDs.
- Hooks that schedule jobs must not log email codes or other one-time credentials.
- Authorization must fail closed when session, member, workspace, subscription, or key metadata is
  absent or malformed.

## Dashboard logout

Use one TanStack helper named `createLogoutMutation`. Put the workflow directly in its mutation;
do not add an `executeLogout` pass-through abstraction.

- Acquire `useQueryClient()` and, when `ZERO_CONTEXT_KEY` is present, `useZero()` inside the helper.
  Do not require callers to pass a query client or `Z`.
- Authenticated app consumers may inject the shared push store's
  `unregisterCurrentDevice`. Routes outside that provider use the context-free unregister
  operation; they never construct a second reactive push store.
- Attempt authenticated push cleanup first, then sign out while Zero and its local databases remain
  intact. Push-cleanup failures are captured and do not prevent the sign-out attempt.
- If sign-out fails, reset the auth-backed query state, report the failure, and stop. Do not close
  Zero, drop its databases, clear the badge, or navigate while the session remains authenticated.
- After sign-out succeeds, close Zero, drop local Zero databases, reset query state and the desktop
  badge, then navigate. Capture failures in these post-auth cleanup steps without preventing the
  remaining cleanup.
- While logout is pending, disable the control and the entire surrounding onboarding form. Replace
  its back arrow with a spinning `LoaderCircle`; do not render retry/error copy for logout.

## Tests

Add focused coverage for the boundary being changed:

- strict metadata decoding and excess-property rejection;
- server-owned member scope and paid/active membership checks;
- read versus `readWrite` authorization;
- immutable update, revoke-only updates, the refused hard delete, and soft delete limited to the
  owner's inactive keys;
- expiration and prefix normalization;
- ownership concealment for keys outside the current member identity;
- direct `apikey` Zero synchronization and user/member display scoping;
- one-time secret reveal without later disclosure;
- Promise callback defects versus expected `APIError` responses.
- best-effort logout ordering, contextual and context-free Zero behavior, and navigation despite
  cleanup failure.

Use current package scripts and test layers. Do not contact real OAuth, email, storage, or billing
providers in unit tests.

## Completion checklist

- Dependencies remain catalog-pinned.
- `/auth` routes and existing clients remain aligned.
- Generated Prisma schema was reviewed when plugin shape changed.
- Metadata uses only `read | readWrite` and server-derived `memberId`.
- No compatibility branch or duplicate projection model was introduced.
- Dashboard reads the existing `apikey` table through Zero and derives an explicit display model.
- Auth callbacks are thin Promise adapters around Effect workflows.
- Relevant schema, hook, authorization, synchronization, derivation, and UI tests pass.
