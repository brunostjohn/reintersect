# Notification Definition Contract

Open this reference when adding or changing an ordinary durable notification.

## Choose a neighboring definition

Inspect the nearest current example under `apps/background-jobs/src/notifications/` before writing
code. Prefer an example with the same recipient relation and product surface, not merely the same
number of fields.

## Definition checklist

1. Choose a stable kebab-case `id` that names the product event.
2. Define an exact `Schema.Struct` payload containing IDs or event facts needed to reload trusted
   domain state.
3. Implement `membersToNotify` as a named `Effect.fn`.
4. Authorize and filter recipients from persisted relationships and `actorId` context.
5. Implement `create` as a named `Effect.fn` that loads current display data and returns the
   current `Notification` interface.
6. Add canonical `NotificationKeys` for every domain object whose deletion or read state should
   affect the row.
7. Put navigation in `redirectUrl`; keep structured UI context in `data`.
8. Register the definition in `notificationsList.ts`.

The source interface currently requires subject, body, tags, delete keys, read keys, and data.
Inspect `lib/notifications/types.ts` before relying on optional fields or action shapes; do not
reproduce that interface here.

## Key semantics

- `deleteKeys` identify domain deletion or invalidation events that remove the notification.
- `readKeys` identify domain views or actions that mark related notifications read.
- Use the shared key constructors. Do not hand-build string keys.
- Include every affected parent boundary needed for cleanup, but do not add speculative keys.
- Test the action that consumes each new key, not only the definition that emits it.

## Recipient semantics

- Return member IDs, not user IDs, because delivery and workspace routing are member-scoped.
- Query only memberships authorized for the event's domain object.
- Respect persisted notification preferences where that notification family defines them.
- Deduplicate through the existing query or an immutable collection transformation when one person
  can be reached through several relationships.
- Return an empty collection when nobody should be notified. Do not create placeholder rows.

## Content semantics

- Use current persisted names and destinations rather than trusting display strings from payloads.
- Keep subject/body concise and understandable outside the initiating screen.
- Keep `data` serializable and intentionally scoped; it crosses realtime and Push projections.
- Use action objects only when the current notification UI supports and needs them.
- Keep internal identifiers out of user-visible prose.

## Rich subject and body

- Build a subject or body that quotes user content (a post title, a reply, a message) with
  `notificationText(parts, { type, lineBreaks, maxLength })` from
  `lib/notifications/notificationText.ts`. Mix `text(value)` for fixed wording with
  `inline(document)` for TipTap content.
- Return `plain` as `subject`/`body` and `rich` as `richSubject`/`richBody`. `rich` is `undefined`
  unless the result holds a `customEmoji` or `mention` node, so plain-only content stores no rich
  copy. Do not hand-build rich documents or run `convertToPlainText` separately.
- Use `lineBreaks: "preserve"` only for a body that should keep paragraphs; subjects collapse.
- Cap excerpts with the shared constants: `NOTIFICATION_EXCERPT_MAX_LENGTH` (220) for short
  excerpts such as direct messages, `NOTIFICATION_REPLY_MAX_LENGTH` (1000) for a reply body. The
  cap counts each emoji or mention atom as one character and appends `…`.
- Durable writes go through `notificationContentFields`, which writes `Prisma.DbNull` for a missing
  rich field. A digest or episode update that returns no `richBody` therefore clears the stale one.
  Never write `null` or omit the field on an update path that bypasses this helper.
- Web Push strips both rich fields; the dashboard renders them statically in rows and toasts.
