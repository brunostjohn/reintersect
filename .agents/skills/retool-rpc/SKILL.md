---
name: retool-rpc
description: Retool RPC patterns for Reintersect admin tools. Use when creating, modifying, or debugging Retool RPCs for internal admin operations.
version: 2.0.0
---

# Retool RPC

The worker (`apps/background-jobs`) registers Retool RPC functions that Retool apps call for admin
work. Read the current sources before changing anything:

- `src/retoolRpc/make.ts` (`makeRpc`), `rpcService.ts` (registration and the polling listener),
  `jsonToRpcSchema.ts` (Effect Schema to Retool argument conversion).
- `src/rpcs/backfillCentral.ts` and `src/rpcs/waitlist.ts` for the two current RPC families.
- `src/backfills/central/rpcResult.ts` and `src/waitlist/rpcResult.ts` for result envelopes.

## Layout

```
apps/background-jobs/src/
├── retoolRpc/            # transport: makeRpc, RetoolRPCService, schema conversion
├── rpcs/<family>.ts      # thin makeRpc definitions, one file per family, re-exported by rpcs/index.ts
├── rpcs/<family>.test.ts # registration shape + behaviour through the registered run
└── <family>/             # logic: request schemas, operations, errors, envelope, pagination
```

Register every new RPC layer in the `RetoolRpcLive` merge in `src/index.ts`. Imports use the
package `#` subpaths (`#retoolRpc/make`, `#waitlist/access`), never `@/` or `../`.

## Convention

Every RPC takes exactly one required JSON argument, `request`, and returns an envelope:

```ts
const payload = Schema.Struct({
  request: Schema.propertySignature(JsonObjectSchema).annotations({
    title: "request",
    description: "The JSON request documented in ...",
  }),
}).pipe(Schema.asSchema);

export const RevokeInviteCode = makeRpc({
  name: "RevokeInviteCode",
  payload,
  run: ({ request }, context) =>
    authorizedRequest(IdRequest, { request, context }).pipe(
      Effect.flatMap(({ input }) => revokeInviteCode(input)),
      waitlistRpcResult,
    ),
});
```

- Decode `request` with the family's strict schema and `{ onExcessProperty: "error" }`, so a forged
  field such as `approvedBy` fails. `Schema.Struct({})` accepts any keys even in strict mode; an
  empty request uses `Schema.Record({ key: Schema.String, value: Schema.Never })`.
- Envelope: `{ success: true, data }` or `{ success: false, error: { code, message } }`. Known
  failures are `Schema.TaggedError` leaves mapped to stable codes; a `ParseError` becomes
  `invalid_request` with the failing paths; anything else is logged and returned as `unavailable`.
- Mutations take the caller from `context.userEmail` (Retool's signed-in user), never from the
  request. A missing or blank caller fails with `unauthenticated` before anything runs, and the
  caller is stored on the record (`createdBy`, `approvedBy`, `requestedBy`).
- `run` executes on `MainLive` only. An RPC that enqueues provides its scheduling layer per call,
  built on `BackgroundJobs.DefaultWithoutDependencies`, around the operation after the request has
  been authorized.
- Lists use keyset pagination: `{ after?, limit? (1-100, default 50) }` in, `{ items, nextCursor }`
  out, with an opaque base64url cursor of the sort key plus id.

## Waitlist RPCs

`src/rpcs/waitlist.ts`, logic in `src/waitlist/`. Error codes: `invalid_request`,
`unauthenticated`, `not_found`, `not_approved`, `code_taken`, `invalid_code`,
`referral_note_not_allowed`, `public_domain`, `invalid_domain`, `already_approved`, `unavailable`.

| RPC | request | data |
| --- | --- | --- |
| `ListWaitlist` | `{ status?: "waiting" \| "approved" \| "all", search?, after?, limit? }` | `{ items, nextCursor }`; waiting oldest first, approved newest `acceptedAt` first, all newest first |
| `LetSomeoneIn` | `{ email, name?, sendEmail? (true) }` | the entry; approves via `retool`, posts the stream `approved` event, queues "You're in" |
| `SendYoureInEmail` | `{ email }` | `{ queued: true }`; `not_approved` unless accepted |
| `RevokeAccess` | `{ email }` | the entry with approval fields cleared; `not_found` |
| `ListInviteCodes` | `{ kind?: "admin" \| "referral" \| "all", includeInactive?, search?, after?, limit? }` | `{ items, nextCursor }` with `link`, `workspace`, `usedBy` |
| `CreateInviteCode` | `{ code?, maxUses? (1, null = unlimited), expiresAt? (ISO), note? }` | the code; `code_taken`, `invalid_code` |
| `UpdateInviteCode` | `{ id, maxUses?, expiresAt?, note? }` | the code; referral codes reject a note |
| `RevokeInviteCode` | `{ id }` | the code |
| `ListApprovedDomains` | `{}` | `[{ id, domain, note, createdBy, createdAt, waitingCount }]` |
| `ApproveDomain` | `{ domain, note? }` | the domain; `public_domain`, `invalid_domain`, `already_approved` |
| `RemoveApprovedDomain` | `{ id }` | `{ removed: true }` |

Referral codes sync to their workspace's members through Zero as whole rows, so they never carry a
`note` or `createdBy`.

## Prospect circle RPCs

`src/rpcs/prospects.ts`, logic in `src/waitlist/prospectCircles.ts`, `prospectCircleList.ts` and
`prospectCircleRows.ts`, sharing the waitlist envelope and errors. They manage `ProspectCircle`
links between an external circle in the Reintersect workspace (`REINTERSECT_HOME_ORGANIZATION_ID`
on the worker) and a prospect's email or company domain; when a matching person creates a
workspace, the home connection (`docs/architecture/connect.mdx`, "Home connection") goes through
that circle. A circle is named by its slug. Extra error codes: `not_configured` (no home
workspace), `not_external`, `already_connected`, `email_taken`.

| RPC | request | data |
| --- | --- | --- |
| `ListProspectCircles` | `{ status?: "open" \| "connected" \| "all" (open), search?, after?, limit? }` | `{ items, nextCursor }`, newest circle first; an item is `{ teamId, slug, name, emoji, visibility, createdAt, link: { email, domain, backfill, createdBy, updatedAt } \| null, connectedTo: [live peer workspace names] }`; `search` matches name, slug, email and domain |
| `LinkProspectCircle` | `{ circle, email?, domain?, backfill?: "none" \| "days30" \| "all" (days30) }` | the item; replaces the circle's link, needs an email or a domain, refuses public domains, an internal or connected circle, and an email linked to another circle. The backfill shares the circle's non-internal posts, replies and call summaries in that window with the prospect |
| `UnlinkProspectCircle` | `{ circle }` | the item with `link: null`; `not_found` without a link |

## Testing

- Registration: build every RPC layer against a fake `RetoolRPCService` whose `register` collects
  entries, then assert each payload converts to exactly
  `{ request: { type: "json", required: true, description } }` with `processSchema`.
- Behaviour: call the registered `run` with `createAllDbsLayer({ seed: false })` and
  `RedisTestLayer`. Assert scheduled jobs by calling the operation with `BackgroundJobsTestLayer`
  (and the family's scheduler over it) and reading `BackgroundJobsTest.getScheduledJobs`.
- PGlite reports unique violations as defects rather than `PrismaUniqueConstraintError`; use
  `createMany({ skipDuplicates: true })` plus `count` for insert-if-absent so tests see the real path.

## Authentication

The connection uses `RETOOL_RPC_RESOURCE_ID` and `RETOOL_RPC_TOKEN`. Access to the resource is
managed in Retool; per-call identity comes only from `context.userEmail`.
