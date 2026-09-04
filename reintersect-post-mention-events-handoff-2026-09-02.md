# Handoff: historical post-mention events

## Goal

Implement post backlinks in a post's Activity list. When another conversation mentions the post, add a compact timeline event similar to GitHub cross-references or Linear relationship activity.

This handoff began as the implementation plan. The feature is implemented in the four-PR Graphite stack ending at PR #1447, including the review fixes and historical backfill described below.

## Repository state

- Workspace: `/Users/healbot/.codex/worktrees/1025/reintersect`
- Branches: `heal-bot/post-mention-events/citation-previews` through `heal-bot/post-mention-events/timeline-ui`
- The implementation is committed in PRs #1444–#1447.

## Implemented follow-up

- Mention writers acquire every involved team row in canonical order before every involved post row, avoiding the prior team/post lock inversion.
- Mention events update only `TeamMessageBoardPostEvent` and the target post's `eventCount`. They do not insert or update `TeamMessageBoardEvent`, `TeamMessageBoardActivity`, or `activitySortPath`, so they do not promote the target in the circle activity feed.
- `pnpm --filter @reintersect/backend db:backfill:post-mentions` scans current post and comment content in stable pages and inserts the earliest recoverable mention per source/target pair.
- Backfill event IDs are deterministic and inserts use the database uniqueness constraint with `skipDuplicates`; the target counter increments in the same transaction only when a row was actually inserted. Re-running the backfill is a no-op.
- The backfill uses the source post or comment creation time because historical edit timestamps for the first mention cannot be reconstructed from current content. Mentions removed before the backfill are not recoverable.

## Product decision: locked

The event means **“this post was mentioned in another post.”** It is historical, not a live index of current mention occurrences.

- Record the first mention from one source conversation to one target post.
- Deduplicate by `(sourcePostId, targetPostId)`.
- Duplicate mention nodes in the same document do not create more events.
- Mentions from later comments in the same source conversation do not create more events.
- Editing the mention out does **not** remove the event.
- Removing and later re-adding the mention does **not** create another event.
- Do not add occurrence counters, reference counts, old/new-content reconciliation, or “mention removed” events.
- Do not change `commentCount`. A mention event increments the target post's existing `eventCount` once when the event is actually inserted.
- Ignore self-references where `sourcePostId === targetPostId`.
- No notifications, subscriptions, unread activity, team-feed reordering, or `TeamMessageBoardActivity` rows are part of this feature.

This matches the common product model:

- GitHub exposes a durable `CrossReferencedEvent` with source, target, actor, and timestamp and no occurrence-count/removal counterpart: https://docs.github.com/en/rest/using-the-rest-api/issue-event-types
- Linear converts a textual issue reference into a separately managed related-issue relationship; removal is an explicit relation action: https://linear.app/docs/issue-relations

## Current implementation map

### Database

`packages/database/prisma/team.prisma`

- `TeamMessageBoardPostEvent` currently represents only reply events.
- A reply event is identified by `replyId`; `sortPath` provides stable threaded ordering.
- `rootPostId` is the post whose Activity list owns the event.
- `TeamMessageBoardPost.eventCount` is the exact count of all owned `TeamMessageBoardPostEvent` rows.

`packages/database/src/events/materialize.ts` and `packages/database/scripts/verify-event-backfill.ts` already define/verify `eventCount` as all event rows, so mention events should participate naturally.

### Writes

- Post server create/edit: `apps/backend/src/mutations/server/post.ts`
- Comment server create/edit: `apps/backend/src/mutations/server/comment.ts`
- Reply event insertion and target counter update: `packages/zero/src/mutations/comment.ts` and `packages/zero/src/mutations/comment.utils.ts`
- Server mutations already validate Tiptap content and run inside the Zero transaction boundary.

### Mention extraction

`packages/tiptap/src/isomorphic/contentHelpers.ts` has `getMatchingNodes` and `getMentionedPersonIds`. Post mentions use Tiptap mention nodes whose decoded attrs have `itemType: "post"` and `id`.

### Reads and UI

- Activity queries: `packages/zero/src/queries/events.ts`
- Page wiring: `apps/dashboard/src/lib/components/teams/postView/PostView.svelte`
- Row renderer: `apps/dashboard/src/lib/components/teams/postView/ConversationEventRow.svelte`
- Row type: `apps/dashboard/src/lib/components/teams/postView/types.ts`

The renderer currently assumes `event.reply` means a real row and no reply means a skeleton. A real mention event therefore needs an explicit discriminator; do not continue using missing `reply` as the only branch.

## Recommended implementation

### 1. Establish the wide-event pattern on the existing table

This change sets the pattern for every future timeline kind, so frame it as "wide sparse
event rows" (Linear's `IssueHistory` model), not as "two mention columns". One table, an
explicit `kind` discriminator, shared columns every kind uses, and inline nullable per-kind
FKs. A later kind (decision published, title changed, relation added) is then a column
addition plus a renderer branch, not a design discussion.

Add an explicit event kind, preserving reply as the default for existing data:

- `reply`
- `postMentioned`

`kind` is the contract. Never infer the kind from which FK happens to be non-null:
`SetNull` on source deletion makes that ambiguous, and a null-source mention row would
masquerade as a reply event with no reply.

Shared column for all non-reply kinds, added now:

- nullable `actorMemberId` relation with `onDelete: SetNull` for the member who performed
  the action. Nearly every future kind needs an actor (reply events are the exception:
  their actor lives on the comment), and backfilling this later across kinds is painful.
  There is no separate timestamp column; the event ULID already encodes creation time.

For mention events add:

- nullable `sourcePostId` relation to the conversation that contained the first mention
- a unique constraint over `(rootPostId, kind, sourcePostId)`

`kind` belongs in the constraint because once-per-pair is a property of the mention kind,
not of the column pair. A future kind that links the same two posts through `sourcePostId`
then gets its own independent dedup slot instead of colliding with mention rows. The
semantically exact form would be a partial unique index on `WHERE kind = 'postMentioned'`,
but Prisma cannot express partial indexes and this repository has no hand-managed index
SQL; do not introduce that here.

Use named Prisma relations because both `rootPostId` and `sourcePostId` point to
`TeamMessageBoardPost`. `rootPostId` is the target/owner; `sourcePostId` is the origin.
The unique constraint is safe across kinds: every reply event has a NULL `sourcePostId`,
and Postgres treats NULLs as distinct in unique indexes.

Deletion behavior: the source relation is nullable with `onDelete: SetNull`. The historical
event and target `eventCount` then remain correct without cross-post delete reconciliation.
Do not snapshot deleted source titles or bodies. Settled: events whose source is missing
(SetNull) or inaccessible are **omitted from reads**; do not build a "rendered as
unavailable" branch. Target deletion should continue cascading its owned event rows.

Pattern boundaries for future kinds (document, do not build now):

- FKs and short scalars go inline as nullable columns. A kind carrying a document-sized
  payload (for example old/new Tiptap title JSON) gets a one-to-one detail table instead:
  Zero syncs whole rows, so fat columns inflate sync payloads for every timeline read.
- Do not use a JSONB payload column for event data: Zero cannot `related()` or
  `whereExists` through JSON, which makes both rendering joins and per-viewer
  authorization unimplementable, and it loses FK integrity and `SetNull`.
- Linear-style coalescing ("added five related issues") is a render-time concern over
  adjacent rows, never merged storage rows.
- Repeatable kinds are unconstrained by default: rows are distinguished by their ULID id,
  and only kinds whose columns appear in a unique constraint have a dedup rule. If a
  repeatable kind ever needs to reference a source post through `sourcePostId`, that is
  the trigger to give it its own FK column or replace the backstop constraint with a
  partial unique index; do not pre-build either. The recorder's lock-then-check is the
  real dedup mechanism, so reshaping the backstop later is a cheap migration.

Mention events are top-level timeline rows:

- Generate a server ULID with `createUlid` when first inserted.
- Use that ULID as both `id` and `sortPath`.
- Leave `parentId` and `replyId` null.

### 2. Add a shared extractor

In `packages/tiptap/src/isomorphic/contentHelpers.ts`, add `getMentionedPostIds`, mirroring `getMentionedPersonIds`:

- traverse all mention nodes
- decode attrs through the existing `mentionAttrsOption`
- retain `itemType === "post"`
- return deduplicated IDs

Do not count occurrences.

### 3. Add one server-side recorder

Create a focused backend helper, likely near the server post/comment mutators, with inputs such as:

- `sourcePostId`
- `actorMemberId`
- current `content`

Behavior:

1. Extract unique target IDs.
2. Remove the source post ID.
3. Resolve only targets the actor can access; do not trust IDs merely because they appeared in JSON.
4. Lock all involved teams in canonical ID order, then all involved posts in canonical ID order, to avoid deadlocks with ordinary post/comment operations.
5. For each target, check for an existing `postMentioned` event with that `(target, source)` pair.
6. If absent, insert one `postMentioned` event and increment that target's `eventCount` by one.
7. If present, do nothing.

The lock ordering is the concurrency mechanism, not an optimization: check-then-insert is race-free only while the target post's row lock is held, and the `eventCount` increment needs that lock anyway. The unique constraint is a backstop that must never fire in practice: `tx.mutate` inserts have no `ON CONFLICT`, so a violation aborts the entire post/comment save transaction and fails the user's edit. Do not skip the locking and "let the constraint dedupe". A Zero client retry after a committed insert sees the existing row through the check and does nothing. Counter changes must be based on rows actually inserted, not the number of mention nodes or candidate targets.

Call the recorder after successful server-side mutation work from:

- post create
- post edit
- comment create, using the comment's containing `postId` as `sourcePostId`
- comment edit, resolving its containing `postId`

No delete or edit-removal path is required. This can remain server-only; optimistic rendering of a backlink in another post is not necessary.

### 4. Keep authorization symmetric

A viewer must be allowed to see both the target post and the source post before seeing the backlink. It is not enough to authorize only `rootPost` as the current query does.

This cannot be expressed by extending the current chained `whereExists` in
`packages/zero/src/queries/events.ts`. It needs a compound OR-of-exists filter, roughly:
`kind = reply` OR (`kind = postMentioned` AND `sourcePostId` is non-null AND an accessible
`sourcePost` exists). Zero's builder supports this via the callback form of `where` with
`or`/`and`/`cmp`/`exists`. The `sourcePost` exists is provably at-most-one via the FK, but
any `{ scalar: true }` there still goes through `zero-scalar-check`.

Apply the same filter to every event query, and update the joins:

- reply events retain current target-post authorization and joins
- mention events additionally require access to `sourcePost`; null-source (SetNull) rows
  are filtered out by the same clause per the settled omit-from-reads decision
- mention rows join the source post title/team data needed for the link and the actor's user data
- `conversationEvents` and `conversationEventById` both need the filter;
  `conversationEventByReplyId` is inherently reply-only and needs no change
- `conversationEventCursors` currently has no consumers anywhere in the apps. Either apply
  the same filter or delete it; leaving it un-updated plants a query that leaks
  unauthorized mention rows to whoever wires it up later.

Do not leak a private circle's post title, actor, or existence into a target post visible to a different audience. A hidden historical row may still be included in the stored `eventCount`; that counter is not the visible pagination total and currently only gates the initial skeleton. Accepted cosmetic consequence: a viewer with access to none of a post's mention sources sees the loading skeletons flash and resolve to an empty list, since `eventCount > 0` gates the skeleton.

### 5. Render a compact event row

Update `ConversationEventRow.svelte` to switch on the explicit event kind.

For `postMentioned`, render a small top-level timeline row, not a reply card:

> Austin mentioned this post in **Source post title** · 8d ago

- Link to the source post itself, not the exact comment. The event is conversation-level and must survive comment edits/removal.
- Use the existing event ULID timestamp or an explicit created timestamp consistently with current event rendering conventions.
- Preserve list row identity as `replyId ?? event.id`.
- Mention events should form their own top-level block and must not interfere with threaded reply grouping.
- The mention branch must not render `ThreadFooter` or any reply affordance. The current markup attaches the reply-composer footer to every `isBlockEnd` row; a mention row is a block of its own and would otherwise pick it up.
- Keep the row low-emphasis. By design the event survives mention removal, so the link may lead to a conversation that no longer references this post.
- Replace the current “no reply means skeleton” assumption with a real kind switch while preserving pending-relation skeleton behavior if Zero can temporarily deliver incomplete related data.

## Explicit non-goals

- Current/live backlink index
- Mention occurrence rows
- Mention reference counters
- Diffing old and new editor JSON
- Removing events when text changes
- One event per comment or per occurrence
- Mention notifications
- Activity unread state
- Circle feed promotion
- Exact comment permalinks from backlink events

The approved backfill intentionally reconstructs only what current content can prove. It uses the post/comment author as actor and the source row's creation time as the earliest recoverable timestamp; it does not claim to recover removed mentions or their exact edit times.

## Focused tests

### Tiptap helper

- extracts post IDs recursively
- deduplicates repeated mentions
- ignores person/circle mentions and malformed attrs

### Backend mutations

- post create creates one event per unique accessible target
- comment create attributes the event to the containing source post
- post/comment edit creates the event when a mention is first introduced
- duplicate occurrences, repeated saves, later comments, and remove/re-add do not duplicate it
- editing the mention out leaves the event intact
- self-reference is ignored
- inaccessible/nonexistent targets create no event and leak no information
- every actual insertion increments only the target's `eventCount`
- retries and concurrent saves preserve one row and one counter increment

### Database maintenance paths

- existing event rows carry the default `reply` kind after migration and render unchanged
- `deriveReplyEvents` ignores existing null-`replyId` rows (it already filters on
  `replyId !== null`), and the `materializePostEvents` recount includes mention rows;
  assert both so the repair path stays correct

### Zero queries

- mention event returns source and actor for a viewer with access to both posts
- event is absent when the viewer cannot access the source
- existing reply pagination, single-reply permalink queries, and threaded ordering remain unchanged

### UI

- reply, mention, and temporarily incomplete rows render the correct branch
- consecutive mention/reply rows preserve spacing and block boundaries
- source post navigation uses the normal post route

## Suggested skills

Invoke these before implementation, in this order as they become relevant:

1. `effect-best-practices` for the backend recorder, locking, and error handling.
2. `zero-mutations` for transactional server writes and counter correctness.
3. `zero-queries`, `zero-frontend`, and `zero-scalar-check` for the authorized polymorphic event query.
4. `svelte-code-writer` and `svelte5-best-practices` before editing either Svelte component.
5. `whitespace-rhythm` for all source changes.
6. `running-tests` for package-level validation and any required code generation.
7. Because the change crosses database, Tiptap, backend, Zero, and dashboard modules, obtain the independent adversarial review required by `AGENTS.md` after the implementation diff exists.

Only load `dev-stacks` if validation actually needs Postgres, Zero, the backend, a local app, or Playwright. Service-backed work must run through `pnpm stack`.

## Validation shape

Start narrow and use repository-owned scripts:

1. Prisma/Zero code generation immediately after the schema change; every downstream
   typecheck and test depends on the generated `kind`/`sourcePostId`/`actorMemberId` types.
2. Tiptap helper tests.
3. Focused backend post/comment mutation tests.
4. Focused Zero event query tests.
5. Svelte autofixer on changed components, then dashboard checks/tests relevant to those files.
6. Wider affected-package typechecks/tests in proportion to failures and risk.

Report every command run, skipped service-backed validation, and any unrelated pre-existing failure separately.
