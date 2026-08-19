# Zero Virtual Lists

Open this reference when using `ZeroVirtualList`, pagination, row contexts, skeletons, or virtual
scroll restoration.

## Ownership

- `@reintersect/zero-virtual-list` owns the list component and row contexts.
- `@reintersect/virtual-svelte` owns the Svelte runes adapter over TanStack Virtual.
- `$lib/components/zero` reexports the dashboard-facing API.

Inspect those packages and an existing consumer before adding props or wrappers. Do not create a
second dashboard-specific virtualizer.

## Data contract

- Pass the registered Zero query and its resource args rather than materializing a parallel array
  cache.
- Use the list's pagination contract and stable row identity. Do not key rows by array position.
- Keep server authorization and sorting in the owning Zero query.
- Keep presentation filters out of pagination cursors unless the query itself owns that filter.
- Treat `complete`, incomplete-with-data, empty, and error as distinct states.

## Layout contract

- The list must live in the intended overflow container; verify which element owns scrolling.
- Give the virtualizer a realistic estimate and let measurement correct variable-height rows.
- Keep row content keyed and avoid stateful row reuse across different domain IDs.
- Preserve focused controls and active text selection during measurement or pagination.
- Use the existing row context when nested controls need the row's identity or virtualizer.
- Skeletons should match the real row's vertical rhythm and density, not a generic card placeholder.

## Pagination and prefetch

- Request the next page through the component/query contract, not an unrelated effect or manual
  cache fetch.
- Trigger prefetch from remaining scroll distance or rendered range using the established list API.
- Prevent duplicate in-flight page requests through existing query/list state.
- Keep the previous rows visible while more data is incomplete.
- Do not infer total completeness from one short client-side array when Zero still reports the query
  incomplete.

## Row interaction

- Keep row navigation separate from buttons, menus, editors, and links inside the row.
- Do not let a nested interactive element accidentally trigger row selection or navigation.
- Preserve keyboard activation and visible focus.
- When an overlay editor temporarily replaces a row region, keep one source of truth for its owner
  and geometry. Read `threaded-lists-and-navigation.md` for the dashboard conversation pattern.

## Validation

- Verify empty, initial loading, cached/incomplete, next-page loading, complete, and error states.
- Verify variable-height measurement and resize behavior.
- Verify keyboard, pointer, and nested-control interaction.
- Verify narrow and wide containers.
- Use the existing load-data workflow only through `dev-stacks`; never invent ports or run service
  commands outside the worktree controller.
