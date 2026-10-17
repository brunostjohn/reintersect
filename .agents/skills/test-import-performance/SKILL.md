---
name: test-import-performance
description: Diagnose and reduce Vitest test startup or runtime overhead caused by transitive imports, broad barrels, fixtures, and isolated workers. Use when module loading or transforms appear to dominate test cost; not for general assertion failures or unrelated application performance.
---

# Test Import Performance

Use this skill when Vitest suites are slow and there is evidence that loading or transforming modules contributes to the cost. Follow the repository's [running-tests](../running-tests/SKILL.md) guidance for commands and validation, and [dev-stacks](../dev-stacks/SKILL.md) for service-backed runs.

## Diagnose the loaded graph

1. Read the package test script and Vitest config. Confirm the worker pool, file isolation, setup files, aliases, and environment before attributing repeated startup cost to forks.
2. Establish a bounded baseline: record the exact command, test files, test count, worker settings, environment, cache condition, and elapsed time. Separate discovery, setup, transforms, and test-body time when the runner exposes that evidence.
3. Trace the actual transitive graph from each slow test through fixture barrels, package exports, and setup modules. Confirm which modules are resolved and loaded; a narrow-looking leaf import can still reach a broad production graph, and a broad-looking import may be cheap if unused exports are tree-shaken.
4. Follow profiler importer chains until the unwanted module disappears from the loaded graph. A fixture-leaf rewrite can move the expensive barrel importer from `createJob.ts` to `memory/flag.ts` while leaving the graph unchanged; a changed importer or faster timing for one module alone does not prove a whole-graph reduction.
5. Change imports only where the measured graph shows avoidable work. A fixture barrel can pull in production services; a renderer that needs one queue helper can otherwise load every handler. Verify the candidate graph after the change.

Do not treat import-lint output or source-level import counts as runtime evidence. The repository's import lint is informational; it does not establish that an import change improves test performance.

## Keep the test contract

- Preserve module initialization and registration side effects that the tested path relies on.
- Keep fixture schemas, realistic service boundaries, test intent, and per-test isolation intact. Do not improve timing by weakening assertions, skipping setup the behavior needs, sharing mutable fixture state, or mocking away the production path under test.
- Prefer a focused module for a genuinely shared helper when the observed graph shows unrelated handlers or services are loaded with it. Keep behavior byte-for-byte when a move alone is sufficient.
- Re-run the same bounded tests after the change, then use `pnpm typecheck:changed` and `pnpm test:changed` as required by [running-tests](../running-tests/SKILL.md). Route suites that need local services through `pnpm stack exec --` as described in [dev-stacks](../dev-stacks/SKILL.md).

## Measure the change

- Compare the same test-file set and command before and after, with the same environment, Vitest settings, and cache condition. Run measurements serially; concurrent heavy jobs distort results.
- Repeat each side at least three times and compare medians. Report the exact suite, files and test count, repetitions, and observed range alongside the median. Keep code validation separate from timing measurements.
- Treat a result as evidence for only the measured suite and machine conditions. Do not extrapolate a focused worker result to the full package, whole repository, or hosted CI without measuring those targets.

Prior evidence from this repository illustrates the limits: a worker suite of 8 files and 53 tests improved from a 29.968-second median to 19.893 seconds (about 34%) after importing the notification service and Redis fixture leaves directly and moving `scheduleChatInlineReply` into a focused module without changing its bytes. A full worker typecheck improved about 6%, which is less conclusive as test-import evidence. In Zero, 229 leaf-import rewrites produced no measured performance gain. Use these as bounded observations, not expected outcomes or a reason to rewrite imports by count alone.
