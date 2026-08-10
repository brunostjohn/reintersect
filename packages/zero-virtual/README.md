# @reintersect/zero-virtual

Vendored fork of the framework-agnostic core of
[`@rocicorp/zero-virtual`](https://github.com/rocicorp/zero-virtual) at v0.6.3
(Apache-2.0; see `LICENSE`). Only `src/core` plus its two shared helpers are vendored —
the upstream React and Solid bindings are not used here; the Svelte binding lives in
`@reintersect/zero-virtual-svelte`.

The source carries the fourteen patch rounds this repo previously maintained in
`patches/@rocicorp__zero-virtual@0.6.3.patch` (far-jump teleport with synthesized
cursors, `reconcileRows` empty-page recovery, paging cooldown, clamped-scroll readback,
`nearEdgeFraction` edge paging with viewport-centered re-anchor, `initialAnchor: 'end'`,
warm-anchor freeze-and-adopt, and the screen-height page-size clamp). Upstream's core
test suites are vendored alongside, adjusted only where our patches intentionally
changed behavior.

Upstream sync: diff `src/core` against the upstream tag being adopted, re-apply the
divergences listed above (they are documented in `docs/packages/zero-virtual.mdx`), and
run this package's tests plus the `@reintersect/zero-virtual-svelte` suite and the
dashboard probe battery.
