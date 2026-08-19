---
name: bonsai-pruning
description: Prepare a Reintersect change for a clean PR stack through a conservative multi-agent refinement funnel. Use before stacking or submitting a PR, or for boy-scout cleanup, canonical Effect or Schema substitutions, unnecessary optional props and callbacks, API pruning, semantic code gardening, or parallel bounded fixes without changing intended behavior.
---

# Bonsai Pruning

Refine a pending change without changing its intended behavior or choosing a new
architecture. Bonsai Pruning is distinct from Project Kaizen: it improves the
current diff and produces a stack-ready working tree; it does not crawl `dev` or
file Linear issues.

Run read-only discovery before any agent edits. Preserve the user's dirty work,
do not stage, commit, submit, or create a PR.

Keep discovery bounded to changed production files, their immediate helpers, and
the canonical types, schemas, or APIs they directly use. Do not turn Bonsai
Pruning into a Project Kaizen crawl. Gardening is file-scoped rather than
hunk-scoped: once a production file is touched, scan the whole file for the
assigned role's explicit fingerprints. Do not expand from that file into
unrelated cleanup.

## Establish the target

1. Read root and nearer `AGENTS.md` files, then every skill required by the
   touched subsystems.
2. Inspect `git status --short`, branch, recent commits, and the intended base.
   Include tracked, staged, unstaged, and relevant untracked files.
3. If the user did not provide a base, resolve the actual target branch and its
   merge base. Do not guess from the current branch name.
4. Record the starting status and changed-file list. Do not reset, stash, or
   overwrite user work. Stop if the working tree changes unexpectedly during a
   write wave.
5. If the branch is `main`, follow the repository safety policy and refuse to
   modify it. If it is `dev`, offer an isolated worktree before editing.

## Refinement funnel

### 1. Correctness and boundary scan

Run this read-only. For a change spanning three or more architectural modules,
new public surfaces, persistence, authorization, lifecycle, retries, or
concurrency, use the thermo-nuclear review skill first. For smaller changes,
the coordinator performs a short boundary scan instead.

Record constraints that gardening must not alter: behavior, transaction and
ordering boundaries, public contracts, persisted data, compatibility, and
authorization.

### 2. Component scan

Run one read-only component review per changed architectural area. Give each
reviewer only its area plus the full diff and its immediate upstream/downstream
boundaries. Ask for local semantic mistakes, incorrect package ownership, and
existing canonical patterns. Do not ask for broad redesigns or unrelated code
searches.

### 3. Gardening scan

<<<<<<< HEAD
Spawn exactly one dedicated read-only reviewer for each of the seven roles below.
=======
Spawn exactly one dedicated read-only reviewer for each of the six roles below.
>>>>>>> 8d8f31448 (docs(decisions): document the MVP pipeline)
Do not merge roles into one generic gardener and do not let the coordinator
silently substitute its own single-pass review. Use `gpt-5.6-luna` with `xhigh`
reasoning when the runtime supports model selection. Run independent scopes
concurrently and queue the remainder when capacity is lower; never omit a role
because the runtime has fewer slots.

<<<<<<< HEAD
Collect seven distinct role reports before arbitration. For each touched file,
=======
Collect six distinct role reports before arbitration. For each touched file,
>>>>>>> 8d8f31448 (docs(decisions): document the MVP pipeline)
each applicable reviewer must return a coverage ledger containing the role's
fingerprints inspected, retained candidates, and explicit rejections. A final
aggregate report is not evidence that every role ran.

Partition a large diff by component before assigning roles. Each changed
production file must receive every applicable role. Give each reviewer an exact
changed-file and changed-function manifest plus the immediate canonical helpers,
schemas, types, and callers it may inspect. Review changed functions deeply, then
run the role's enumerated fingerprint inventory across the rest of every touched
file. This touched-file pass is required even when a candidate's exact line was
unchanged from the base.

Before dispatch, collect the narrow deterministic diagnostics already available
for the assigned files from the workspace formatter, linter, TypeScript,
whitespace checker, and Knip when proportionate to the scope. Give those
diagnostics to reviewers as exclusions. Do not run a broad workspace command
merely to create this baseline; the purpose is to reserve agent judgment for
semantic work that deterministic tools cannot prove.

Give every reviewer this shared brief:

> You are a code gardener, not a correctness reviewer. Preserve intended
> behavior. Do not report architecture, security, concurrency, authorization,
> compatibility, or product concerns. Inspect every assigned changed production
> file and its direct boundaries. Review changed functions deeply and scan the
<<<<<<< HEAD
> whole touched file for your role's named fingerprints. Report every concrete
> semantic simplification or evidence-backed readability improvement; small
> findings are valuable.
=======
> whole touched file for your role's named fingerprints. Report every concrete semantic
> simplification; small findings are valuable.
>>>>>>> 8d8f31448 (docs(decisions): document the MVP pipeline)
>
> Prefer deleting hand-built mechanics in favor of an existing canonical
> Effect, Effect Schema, TypeScript, Svelte, Zero, or repository primitive.
> Verify the exact replacement against the workspace's pinned declarations,
> implementation, and nearby canonical usage. A familiar name is not proof of
> equivalent behavior.
>
> Preserve semantic vocabulary. Two expressions that are currently equal are
> not duplicates when they name distinct capabilities, policies, states, or
> business decisions that may diverge. Do not replace `canEdit` and `canDelete`
> with `isAuthor` merely because both currently derive from it.
>
> Do not report diagnostics already produced directly by the workspace's
> formatter, linter, TypeScript, whitespace checker, or Knip. Do not report
> syntax-only substitutions or native-method-to-namespace-method spelling
<<<<<<< HEAD
> changes. Do not introduce a new helper unless it is an existing canonical
> owner or a cohesive boundary that materially removes cognitive load,
> branching, state, parameters, or repeated transformations.
>
> Every finding needs an exact file and line, category, the stronger invariant,
> canonical primitive, or concrete comprehension burden, evidence proving it,
> the exact deletion or replacement, and a one-sentence directness rationale.
> For API tightening, include a complete caller census. If the proof or exact
> edit cannot be named, do not report it. End with files and functions inspected.
=======
> changes. Do not introduce a new helper unless it is an
> existing canonical owner or the finding proves net deletion of branching,
> state, parameters, or repeated transformations.
>
> Every finding needs an exact file and line, category, the stronger invariant
> or canonical primitive, evidence proving it, the exact deletion or
> replacement, and a one-sentence directness rationale. For API tightening,
> include a complete caller census. If the proof or exact edit cannot be named,
> do not report it. End with files and functions inspected.
>>>>>>> 8d8f31448 (docs(decisions): document the MVP pipeline)

A rejection is scoped to the proposed mechanic, not to the syntax containing
it. For example, rejecting `.some` to `Array.some` as cosmetic does not reject
deleting an entire duplicate recursive traversal that happens to contain
`.some`. Reviewers must not use another role's rejection as coverage for their
own fingerprint inventory.

Use these dedicated roles and add the role-specific instructions to the shared
brief.

#### 1. Canonical Effect primitive hunter

- Find manual branching, nullable handling, collection normalization,
  accumulation, time access, resource handling, error handling, retries, or
  workflow wrappers that exactly reimplement a native Effect API.
- Prefer exact semantic substitutions such as `Array.ensure(value)` for an
  array-or-item normalization branch, `Option.fromNullable`, `Option.match`,
  `Array.filterMap`, `HashSet`, `HashMap`, `Match`, `Clock.currentTimeMillis`,
  and scoped resource primitives.
- Recognize normalization even when it is distributed across both arms of a
  conditional. For example,
  `Array.isArray(value) ? value.includes(item) : value === item` is exactly
  `Array.ensure(value).includes(item)`. The union-shaped public input contract
  remains intact; replacing its internal branch does not tighten that contract.
- Inspect the pinned implementation before claiming performance or allocation
  benefits. Reject cosmetic substitutions such as spread to `Array.append`
  when the implementation performs the same spread.
- A namespace preference is never a finding by itself. Reject `.some(...)` to
  `Array.some(...)`, `.map(...)` to `Array.map(...)`, spread to `Array.append`,
  method chains to `pipe`, and equivalent callback reshuffling when the same
  branch, callback, allocation, and traversal remain. Retain a primitive only
  when it deletes type dispatch, nullable branching, temporary sentinel arrays,
  mutation, manual accumulation, resource plumbing, or another named mechanic.
- Reject an `Option` or `Match` rewrite that expands a direct one-branch ternary
  into more combinators. Canonical vocabulary does not outweigh directness.
- Account for every manual `Array.isArray`, nullable normalization ternary,
  hand-built collection transform, and ambient Effect capability access in the
  assigned functions. Report the canonical replacement or an explicit rejection
  reason in coverage; do not silently skip the pattern. An explicit rejection
  must compare the candidate rewrite's behavior, not merely cite the existing
  union input contract or the fact that the original normalization is embedded
  in a larger expression.
- Perform that accounting across the whole touched file, not only added or
  modified lines. Mark an unchanged-line candidate as `touched-file adjacent`
  so the coordinator can distinguish it from changed-hunk cleanup.

#### 2. Schema and decoder hunter

- Find manual `typeof`, `Array.isArray`, property-existence, literal, enum-like,
  nullable, JSON, or object-shape checks at input and persistence boundaries.
- Replace them with an existing canonical Effect Schema, schema composition, or
  a schema-derived type. Do not create a parallel schema for one call site.
- Keep ordinary internal control-flow guards when no decoding boundary exists;
  using Schema must remove validation machinery rather than disguise a branch.
- Account for every manual boundary-level `typeof`, `Array.isArray`, `in`, JSON
  parse, and property-shape check in the assigned functions. Report the schema
  replacement or an explicit rejection reason in coverage.

#### 3. API necessity and caller-census gardener

- Trace every caller of optional props, callbacks, options, nullable modes,
  flags, and defaults introduced or touched by the change.
- When a closed internal caller census proves absence is impossible, propose
  making the input required and delete optional chaining, fallback callbacks,
  guards, and duplicated state caused by the weaker contract.
- Preserve separate semantic capability names even when their current rule is
  identical. Treat exported, public, or open-world callers as unproven.
- Account for every optional prop, callback, mode, and fallback touched by the
  change. Include the complete caller census or explicitly state why the
  contract remains legitimately optional.

#### 4. Single-source-of-truth and drift gardener

- Find duplicated schemas, validators, literals, unions, mappings, defaults,
  normalization policies, and derived data with one evident canonical owner.
- Prove the occurrences represent the same concept, not merely equal values.
- Derive from the existing owner. Do not create a new shared constant or helper
  solely to replace two readable literals or expressions.
- Before proposing a new owner, prove the alleged drift can still typecheck.
  Reject constants introduced only to prevent a typo already rejected by a
  literal union, schema-derived contract, registered API, or exhaustive type.
- Do not generate readable prompt or policy prose from validator tables merely
  to avoid duplicated wording. Reuse canonical literal vocabularies in prompts
  when exact tokens must agree, but preserve explicit human-readable policy
  explanations unless canonical prose metadata already exists.

#### 5. Indirection, control-flow, and data-flow gardener

- Find pass-through functions, one-use wrappers, redundant async boundaries,
  repeated normalization, dead modes, unnecessary intermediates, nested
  branches, manual loops, and local mutation.
- Prefer an exact deletion, direct composition, or existing primitive. A new
  helper must delete more conceptual machinery than it adds.
- Preserve names that carry domain intent or form a deliberate future policy
  seam, even when their implementation is currently one expression.
- Do not report a one-use local merely because it can be inlined. The edit must
  remove a wrapper, branch, state transition, or repeated transformation and
  leave the owning expression more direct; semantic section/result names are
  evidence for retaining the local.
- Compare every new or changed local traversal with existing helpers in the
  touched file. Report deletion when another helper already implements the same
  recursion, predicate set, ordering, and result semantics, even if the Effect
  role correctly rejected changing an individual native method inside it.

<<<<<<< HEAD
#### 6. Readability and cognitive-load gardener

- Read each changed function in execution order as a maintainer who did not
  author it. Find overly complex or hard-to-read control flow, interleaved
  phases, distant setup and use, ambiguous or overloaded names, dense compound
  conditions, hidden state transitions, and functions that mix unrelated
  decoding, transformation, persistence, or side-effect responsibilities.
- Prefer a linear domain narrative: acquire inputs, establish invariants,
  transform data, perform effects, and return the result. Recommend reordering,
  naming, direct composition, or a cohesive existing boundary when it makes
  those stages visible without changing their order or settlement semantics.
- Treat nested `Effect.gen`, `pipe`, `Match`, and collection combinators as
  ordinary code, not automatically idiomatic code. Report them when the reader
  must mentally reconstruct hidden branches, modes, or intermediate shapes that
  a more direct Effect composition would expose.
- Preserve useful semantic intermediates, domain vocabulary, long linear query
  expressions, and local names that make phases legible. Shorter code is not
  necessarily clearer code.
- Reject taste-only renames, formatting preferences, arbitrary function
  extraction, and requests to split code only because it is long. A finding
  must identify the exact comprehension burden and an exact rewrite that
  reduces the number of concepts, modes, branches, or responsibilities a reader
  must track at once.
- Account for every changed function and every materially expanded function in
  the touched file. Record the readability burden and rewrite, or explicitly
  state why its control flow, vocabulary, and responsibility boundaries remain
  direct.

#### 7. Surface and ownership gardener
=======
#### 6. Surface and ownership gardener
>>>>>>> 8d8f31448 (docs(decisions): document the MVP pipeline)

- Find needless exports, pass-through props, misplaced helpers, duplicate
  package ownership, and private implementation details exposed through APIs.
- Find repeated prop drilling where an existing owner or a small local context
  could remove wiring, but report new context or ownership movement as Amber.
- Distinguish unused surface reported by Knip or lint from semantically
  unnecessary surface that requires caller and ownership analysis.
- Exclude symbol-inventory findings: `export` with no internal imports,
  internal-only exports, unused exported types or constants, unreferenced files,
  and ordinary unused props, parameters, or locals. Those belong to Knip,
  TypeScript, or lint even if the reviewer discovered them manually.
- Retain a surface finding only when references alone are insufficient: for
  example, a context setter and module are referenced but no consumer reads the
  context, a prop is forwarded through callers but ignored by its final owner,
  or optional wiring remains despite a closed caller census proving presence.

## Semantic arbitration

The coordinator is an evidence arbiter, not a finding counter. Reconcile every
report before creating packets.

Reject a candidate when:

- a formatter, linter, TypeScript, whitespace check, or Knip directly reports
  it without semantic investigation;
- it compresses distinct domain concepts because their implementations happen
  to be equal today;
- it only swaps syntax or API spelling without deleting mechanics or improving
  ownership;
- it is justified only by a repository preference for Effect collection
  combinators while preserving the same native traversal and callback;
- it introduces a helper, constant, type, or abstraction without proven net
  simplification;
- it removes optionality without a complete closed-world caller census;
- it claims equivalence, performance, or allocation improvements without
  verifying the pinned implementation and relevant edge cases;
- it duplicates another finding or conflicts with a more canonical existing
  primitive.
- it is an unused-symbol/export inventory item that Knip, TypeScript, or lint
  can determine from references without semantic reasoning;
- it proposes a new SSOT owner for a relationship already enforced by a typed
  registry, literal union, schema-derived API, or exhaustive compiler check;

Do not reject a canonical normalization because it preserves a union-shaped
input contract. Replacing a repeated type-dispatch branch with a primitive such
as `Array.ensure` deletes mechanics even when the normalized value is consumed
immediately rather than assigned to an intermediate.

Retain a candidate only when the report shows:

1. the semantic concept or stronger invariant;
2. where that invariant is proven;
3. the canonical owner or primitive, when one exists;
4. the exact branches, wiring, or duplicated machinery removed;
5. why behavior, ordering, errors, and public meaning remain unchanged.

<<<<<<< HEAD
For a readability candidate that does not delete machinery, replace items 1 and
4 with the exact comprehension burden and the structural rewrite that reduces
the concepts, modes, branches, or responsibilities held in mind at once. Do not
accept line count, personal taste, or unfamiliarity as evidence.

=======
>>>>>>> 8d8f31448 (docs(decisions): document the MVP pipeline)
Prefer canonical substitution and net deletion over line-count reduction.
Equality of expressions is not equality of concepts.

Before retaining any Effect primitive candidate, write the deleted mechanic in
plain language. Before retaining any surface candidate, write why reference
inventory alone cannot prove it. If either sentence is empty, reject it.

<<<<<<< HEAD
Before completion, verify that all seven role reports and their touched-file
=======
Before completion, verify that all six role reports and their touched-file
>>>>>>> 8d8f31448 (docs(decisions): document the MVP pipeline)
coverage ledgers were received. If a role is absent or a touched file has no
candidate and no explicit role-specific rejection, send it back for completion
instead of silently treating the scan as exhaustive.

## Patch manifest and ownership

The coordinator reconciles discovery before starting edits. Do not edit while
review agents are still running.

Create a patch manifest in the task response with one packet per independently
writable change:

| Packet | Objective | Allowed paths | Category | Dependencies | Validation |
| --- | --- | --- | --- | --- | --- |

Only create parallel packets with disjoint allowed paths. Treat shared schemas,
types, exports, barrels, generated files, package manifests, migrations, and
public interfaces as dependency boundaries even when the paths differ.

Classify candidates:

- **Green — apply automatically:** a private local canonical-primitive
  substitution with verified equivalent semantics; non-exported one-use wrapper
  removal; redundant local annotation or cast removal; unnecessary intermediate
  removal; and duplicated private machinery proven to represent the same
  concept and consolidated into its existing owner.
- **Amber — report, do not apply:** Effect lifecycle or error semantics,
  schema substitutions, optional API tightening, component prop or callback
<<<<<<< HEAD
  changes, new context, exported API simplification, readability changes that
  reorder operations, extract boundaries, or rename domain concepts, test
  changes, or changes spanning files or packages.
=======
  changes, new context, exported API simplification, test changes, or changes
  spanning files or packages.
>>>>>>> 8d8f31448 (docs(decisions): document the MVP pipeline)
- **Red — report, do not apply:** public contracts, authorization, migrations,
  Zero schema, retries, concurrency, compatibility, configuration, generated
  output, or dependency changes.

Never classify comment removal, cosmetic native-API spelling, semantic alias
removal, or a new helper with no net deletion as Green.

An implementation agent may read any relevant code. It may write only its
packet's allowed paths and only its approved categories. If it finds a useful
change outside that scope, return an `ownership-expansion` candidate containing
the path, the simplification, affected packets, and whether it is required or
incidental. The coordinator then adds a local extension, creates a foundational
packet first, or defers it. Never let the discovering worker edit the shared
surface opportunistically.

## Parallel implementation

<<<<<<< HEAD
Spawn one implementation agent for each independent Green packet, up to eight
=======
Spawn one implementation agent for each independent Green packet, up to five
>>>>>>> 8d8f31448 (docs(decisions): document the MVP pipeline)
total. Use `gpt-5.6-luna` with `xhigh` reasoning when available. If capacity is
lower, queue remaining independent packets; do not remove their ownership
constraints.

Each worker receives:

- the packet objective and intended behavior;
- allowed and forbidden paths;
- the applicable subsystem skills and local invariants;
- its line and file budget;
- its exact narrow validation command;
- an instruction not to run formatter autofix, codegen, package installs,
  staging, commits, or broad validation.

Workers return the files changed, a concise diff summary, validation result,
and every `ownership-expansion` candidate. Reject any write outside the packet.
If no safe independent packets exist, make the changes sequentially instead of
inventing parallelism.

## Integration and validation

After all workers return:

1. Inspect every packet diff against the manifest and resolve permitted
   integration fallout sequentially.
2. Load `whitespace-rhythm` and run the whitespace check on the exact touched
   source files. Run formatting once, centrally, only on those files when it is
   needed and does not widen unrelated churn.
3. Load `running-tests` and run the merged narrow validation plan. Use
   `dev-stacks` before any service-backed command, local application, or E2E.
4. Report pre-existing or unrelated failures separately. Do not automatically
   reset, revert, or retry by broadening scope.
5. Do not create a stack, stage files, commit, push, or submit. Recommend
   stack boundaries only when the user asks for that next step.

## Completion response

Report:

- the base and scope reviewed;
- constraints preserved by the boundary scan;
- Green packets applied and their file ownership;
- Amber and Red findings deferred, including ownership-expansion candidates;
- exact validation performed and any gaps;
- suggested PR-stack boundaries, if requested.
