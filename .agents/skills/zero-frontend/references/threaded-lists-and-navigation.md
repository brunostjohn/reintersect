# Threaded Lists And Navigation

Open this reference for conversation rows, inline composer overlays, permalink targeting, or list
navigation that coordinates with virtualization.

## Ownership

Keep one owner for each state:

- Zero owns synchronized rows and mutation results.
- The list owns virtual measurement and visible range.
- The route owns URL/permalink intent.
- The composer/editor owns draft content and editing state.
- An overlay coordinator may own temporary geometry, but must not duplicate domain state.

Do not add a second store that mirrors query rows, selection, draft content, or mutation status.

## Composer overlays

- Anchor overlays to stable row IDs and measured geometry.
- Preserve the original row's accessible identity and prevent duplicate interactive copies.
- Recompute geometry only from actual layout/scroll changes; avoid request-animation-frame loops
  that continuously poll stable state.
- Keep draft persistence in the established editor/draft owner.
- Ensure cancellation and successful submission release overlay ownership and restore row behavior.
- Avoid dependency bags, operation-token state machines, and wrappers that only forward one action.

## Permalinks

- Parse and validate route-owned IDs once at the route/navigation boundary.
- Let the query authorize and resolve the target row; a URL is not proof of access.
- Load enough pages to reach a valid target through the list's pagination contract.
- Distinguish target-not-yet-loaded from complete absence.
- Scroll/focus only after the target has rendered and measurement is available.
- Keep URL history behavior intentional when selection changes or the target disappears.

## Mutation behavior

- Use the contextual registered mutator.
- Await the client result only when optimistic acceptance gates the interaction.
- Await the server result for authoritative success, navigation, or destructive completion.
- Inspect the result discriminant and preserve recoverable editor input on failure.
- Do not refetch synchronized rows after a successful mutation.

## Verification

Cover target authorization, initial unloaded targets, pagination to target, complete absence,
variable-height rows, back/forward navigation, overlay cancellation, mutation rejection, keyboard
focus, and narrow containers.
