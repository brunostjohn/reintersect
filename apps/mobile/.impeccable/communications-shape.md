# Mobile communications shape

Status: approved implementation scope for web parity.

## Job and screen topology

A conversation timeline must show replies and the activity that changes its meaning. Keep one chronological list. A circle retains its current header and opens to Conversations; a compact circle-level choice exposes Apps without adding another root tab. App stream filters stay within Apps, and every app conversation opens the existing conversation route.

## Event rows

| Event | Presentation | Primary interaction |
| --- | --- | --- |
| Reply | Existing reply card | Reply and react |
| Mention | Actor, source conversation, time | Open the authorized source conversation and referenced reply when present |
| Agent execution | Actor, agent label, time and run state | Open the associated agent conversation |
| Resolved or updated decision | Actor, event verb, time and historical decision state | Open that decision revision, including removed or superseded revisions |

Activity rows use a quiet timeline treatment distinct from reply cards. A missing related record is an unavailable state, not an empty row or a link to a different record. Parent-post and list failures show an explanation and retry; a completed empty timeline remains an empty state. Touch targets are at least 44 points and text wraps without hiding the event verb or time.

In direct messages, the list viewport ends above the measured floating composer and its blur, including when the composer grows or follows the keyboard. The newest persisted message remains readable and long-pressable without sending a later message or nudging the list.

## Circle Apps

Conversations and Apps are peers only inside a circle. Apps shows All and stream chips, a subscribed-only default, a Show all choice when unsubscribed streams exist, and the existing per-stream subscription actions. A stream's unread count is measured from its visit watermark; mark seen only after visible app conversations establish the visited activity boundary. Loading, permission, error, no-stream and empty-filter states remain distinct. Existing app conversation cards preserve author, title/content preview, recent activity, updates, and the link to the full conversation.

## Boundaries and verification

Use existing authorized Zero queries and mutators. Do not infer a mention source, historical decision, or agent run from the current post. Preserve post-read semantics and circle admin permissions. Reuse the catalog; request any missing copy keys from the catalog owner. Exercise every event kind and the historical-decision query with representative fixtures, then typecheck/copy audit and verify the circle choice and app stream filters on the selected iOS Simulator. No physical-device testing.

## Conversation resources and agent runs

Below the post body and decision, show an agent-run group only when the authorized execute query returns runs for this post. Keep each run a 44-point route to its agent chat, with its latest phase and owner legible at a glance. A run needing an answer stays conspicuous; the agent chat owns the response controls.

When the memory extras flag is enabled, show attached and related external resources and linked conversations in a compact resources group. Linked resources come first, then mentions, then related results. Opening a resource uses its validated link; opening a linked conversation uses the native conversation route. Post authors, circle managers, and workspace managers can unlink a row. The row disappears after server acknowledgement, with an inline Undo action until another operation or navigation dismisses it. Failure keeps the row and offers retry. The resources group stays absent when there are no rows or when the flag is off, rather than presenting an empty placeholder.

## Home favourites and circle bookmarks

Home circles and people expose add/remove favourite from a long-press menu; the same menu on a favourite row adds move up/down. The existing backend mutators own ordering and analytics. The row remains a 44-point navigation target, and the context menu is the editing affordance rather than a permanent trailing control on every row.

Circle bookmarks live beneath the circle hero and choice control, before conversations or app streams. Links open the validated web address; folders expand in place. Everyone with circle access can read them. Only owner/admin sees add/edit/move/delete controls. An inline form keeps link/folder fields beside their context, lets the shared emoji picker stay visible, and preserves drafts until a confirmed save. Empty, loading, failure, limit, and delete-confirmation states use existing catalog messages. Folder moves are one level deep and reordering uses explicit move up/down actions instead of desktop drag-and-drop.
Post execution opens a native sheet from the post action or a reply's long-press menu. The sheet keeps the post in context, lets the member choose an available model and effort, and accepts an optional direction note. The action remains disabled while the model list loads or no model is available. A failed submission leaves the sheet and note in place; a confirmed submission opens the native agent run. The feature-gated action stays absent when agents are unavailable.

Each reply card also keeps a quiet 44-point More options control beside its author and time. It opens the same actions as a card long press, so editing, sharing, thread subscription, execution, and deletion remain discoverable and accessible without changing the compact reply body.
