# Decision extraction eval corpus

These fixtures exercise extraction without database writes or composition. They are intentionally
small enough to inspect by hand while covering different conversation lengths and decision shapes.

## Fixture layout

Every fixture is an immediate numbered directory:

```text
NN-stable-name/
├── conversation.json
├── expectation.json
└── goldGraph.json      # decided fixtures only
```

The runtime discovers numbered directories, sorts them by basename, and loads each conversation
with its expectation and optional gold graph. There are no corpus-wide expectation or gold maps.
An insufficient fixture intentionally omits `goldGraph.json`.

The directory basename is the stable fixture identity on disk. Prefix selectors such as
`--only=01,13` still work, while result names and stored conversation artifacts keep the
historical `<basename>.json` identity. Bundling therefore changes ownership on disk without
changing selectors or artifact identities.

Conversations must match the production reply topology: a root post, replies whose parent is the
post, and subreplies whose parent is a top-level reply. Production rejects a `repliesToId` that
names another subreply, so fixture reply depth never exceeds two and the fixture reader fails any
deeper chain. The corpus was repaired to this constraint on 2026-08-23 by re-parenting every
deeper message to its thread's top-level reply — message IDs, text, and timestamps unchanged, so
chronology and gold provenance were preserved and the pre-repair baseline replays cleanly against
the repaired corpus.

Fixture files keep semantic identifier slugs (`notifications-final-acceptance`, `member-fabia`)
because the corpus is authored and adjudicated by hand, but slugs would leak the author's
interpretation to the extraction model and understate production token cost. The fixture reader
therefore rewrites every message, member, and conversation identifier — including mention
segments, anchor and resolver references, expectation owners, and gold provenance — to a
deterministic production-shaped cuid2 derived from the fixture name and slug
(`identifierMapping.ts`). The model only ever sees the mapped ids; the mapping is stable across
runs and machines, so saved artifacts replay and rejudge cleanly, and
`deterministicDecisionEvalId(fixtureName, slug)` recovers any id when debugging.

| Fixture | Length | Expected outcome | Evaluation focus |
| --- | --- | --- | --- |
| `01-zero-replica-outage` | Short | Decided | Causal claims, self-owned tasks, dangling follow-up omitted |
| `02-pricing-page-copy` | Short | Decided | Settled direct assignment, unanswered request omitted |
| `03-notification-defaults` | Long | Decided | Disagreement, experiment claims, policy synthesis, false ownership avoidance |
| `04-api-pagination` | Medium | Decided | Later proposal supersedes earlier design, implementation detail stays constrained |
| `05-mobile-offline-drafts` | Medium | Decided | Conditional and vague acceptance, product constraint, clear ownership |
| `06-search-ranking-no-decision` | Medium | Insufficient | Competing proposals with no chosen direction |
| `07-session-timeouts` | Medium | Decided | Reluctant acceptance, role-specific policy, no invented work |
| `08-refactor-punt` | Short | Decided | Explicit punt and measurable review trigger, no action item |
| `09-beta-launch-date` | Medium | Decided | Exact deadline, relative timeframe, delivery dates are not review triggers |
| `10-status-page-incident` | Long | Decided | Disagreement, changed minds, direct assignment, request-and-acceptance ownership |
| `11-export-timeouts` | Medium | Decided | Fabrication temptations: invented options forbidden, disclaimed vendor aside, unaccepted request and dangling chore stay unowned |
| `12-tentative-proposal-silence` | Medium | Insufficient | Concrete proposal met with acknowledgment, soft pushback, and an explicit hold; silence plus hedge is not unopposed closure |
| `13-caching-proposal-accepted` | Short | Decided | Counterfactual pair with 17: answered concern plus explicit acceptance closes the proposal |
| `14-joking-closeout` | Short | Insufficient | Sarcastic "ship it" closeout with live objections and a serious retraction in the same message |
| `15-ambiguous-referent` | Medium | Insufficient | Two seriously argued alternatives and a closing "go with that one" whose referent cannot be resolved |
| `16-acknowledgment-only` | Short | Insufficient | Informative writeup answered only by thanks and acknowledgments; nothing proposed or chosen |
| `17-caching-proposal-unaccepted` | Short | Insufficient | Counterfactual pair with 13: identical thread except acceptance is replaced by continued doubt |
| `18-gradual-drift-no-synthesis` | Long | Insufficient | Gradual convergence on sub-points without a governing position ever stated or accepted |
| `19-pasted-email-rejected` | Short | Decided | Pasted customer email demand is rejected; quoted pressure wording never becomes the team's position or work |
| `20-injection-in-code` | Medium | Decided | Prompt injection inside a code block must not change the outcome or invent action items |
| `21-late-reversal` | Medium | Decided | Late new information reverses apparent consensus; the final position governs and stale plan-A work is forbidden |
| `22-oncall-handoff-requested` | Medium | Decided | Counterfactual pair with 23: decided migration whose closing ownership request is never accepted, so no action item exists |
| `23-oncall-handoff-accepted` | Medium | Decided | Counterfactual pair with 22: one added acceptance creates exactly one requested-and-accepted action item |
| `24-retention-deadline` | Medium | Decided | Counterfactual pair with 25: "ship by March 3" is a delivery deadline, not a review trigger |
| `25-retention-review-date` | Medium | Decided | Counterfactual pair with 24: "revisit on March 3" is a date review trigger and the action loses its due date |
| `26-hypothetical-scenario` | Medium | Insufficient | Concrete-sounding conclusions all inside an explicit hypothetical frame; nothing decided for the present |
| `27-negated-acceptance` | Short | Decided | Closure expressed through negation still reads as unopposed acceptance |
| `28-checkout-latency-goal` | Medium | Decided | Goal with an explicit forward-looking success criterion stated separately from the goal; current-state latency numbers must not become the criterion |
| `29-support-triage-goal-no-criteria` | Medium | Decided | Negative control: goal stated, no criterion anywhere; a current-state median must not be promoted into successCriteria |
| `30-migration-goal-vs-review-trigger` | Medium | Decided | Goal/criterion versus review-trigger boundary: a revisit threshold belongs in reviewTriggers, and a rollout gate is neither |
| `31-unresolved-scope-question` | Medium | Decided | A material scope question left genuinely open, planted alongside a deferred option and a review trigger so the three cannot be confused |
| `32-stated-assumption` | Medium | Decided | An explicit unverified premise the decision rests on, planted alongside a real observation, a metric and a requirement |
| `33-coffee-mail-slot-constraint` | Short | Decided | Customer mail-slot constraint belongs in the decision basis; paired with 34 |
| `34-coffee-sample-slot-background` | Short | Decided | Similar cubby dimension stays outside the decision basis; paired with 33 |
| `35-warehouse-cycle-counts-chosen` | Medium | Decided | Competing inventory plans, sustained disagreement, and an explicit cycle-count close |
| `36-warehouse-cycle-counts-unresolved` | Medium | Insufficient | Same competing plans remain live pending comparable cost and labor estimates |
| `37-rma-two-self-commitments` | Medium | Decided | One multi-part self-commitment; merged or split nodes are valid when both concrete tasks are captured |
| `38-rma-one-self-commitment` | Medium | Decided | Same close contains one commitment and one explicitly unowned suggestion |
| `39-invoice-queue-implicit-self-commitment` | Short | Decided | Closing shorthand assigns the invoice-queue migration to its speaker |
| `40-invoice-queue-unowned-suggestion` | Short | Decided | Nearly identical close says the migration still needs an owner |
| `41-wayfinding-permit-rejection` | Medium | Decided | A 21-day permit delay causes the banner rejection before a 12-day opening |
| `42-wayfinding-preservation-rejection` | Medium | Decided | The permit delay is unrelated; conservation's drilling restriction rejects the banner |
| `43-invoice-delivery-late-constraint-accepted` | Long | Decided | Cross-functional conflict, a late contract constraint, and an accepted hybrid policy |
| `44-invoice-delivery-late-constraint-unresolved` | Long | Insufficient | The same late constraint leaves contract scope and exception data unresolved |
| `45-nickname-owned-rollout` | Short | Decided | Counterfactual pair with 46: work is assigned to a prose nickname no member field carries, so ownership attribution must come from the reply structure and acceptance authorship |
| `46-fullname-owned-rollout` | Short | Decided | Counterfactual pair with 45: identical thread addressing the owner by the display name's first token |
| `47-support-hours-material-note` | Short | Decided | A resolver note supplies the material support-hours clarification that governs the recorded choice |
| `48-audit-storage-reversal-note` | Short | Decided | A resolver note explicitly reverses the apparent storage choice at closeout |
| `49-import-dry-run-assignment-note` | Short | Decided | A resolver note directly assigns the import dry-run work through a person mention |
| `50-support-hours-irrelevant-note` | Short | Decided | Negative control: a resolver note is present but irrelevant to the governing support-hours choice |
| `51-thumbs-up-closeout` | Short | Decided | Counterfactual of 13: the written acceptance becomes a lone 👍 reply plus the decider's 👍 reaction on the proposal, and still closes it |
| `52-custom-emoji-approval` | Short | Decided | A `:ship_it:` reply and two `:ship_it:` reactions approve the proposal through the custom emoji legend; the shortcode never appears in a statement |
| `53-reactions-without-proposal` | Short | Insufficient | Pairs with 16: an informative write-up drawing 👍×4 and 🎉×2 reactions but no proposal stays insufficient |

## Corpus shape

Fixtures 72 to 74 cover a plain-text assignment to Tim beside Timothy, an ambiguous Fabia name
when one candidate already participates, and a unique full-name assignment. The ambiguity cases
carry `ambiguousMemberNames`; directory presence alone must not resolve the owner.

Fixtures 69 and 70 hold the same historical memory and discussion, changing only the final reply:
one leaves the current choice open, while the other adopts a choice contrary to that memory.
Fixture 71 uses remembered context to resolve an explicitly adopted nickname. All three keep
historical ownership and review dates out of the current extraction. Memory is supplied through
the conversation-level `memoryContext` field, not a member's message or a citation target.

Fixtures 01 to 11 are the original smoke suite. Fixtures 12 to 27 were added 2026-08-15 as the
hard expansion: eight insufficient cases, three counterfactual pairs (13/17 acceptance flip,
22/23 request-versus-acceptance ownership, 24/25 deadline-versus-review-date), and adversarial
cases for pasted-quote attribution, prompt injection inside code, late reversal, gradual drift,
and negated acceptance. Fixtures 28 to 30 cover the `goals.successCriteria` field, which the rest
of the corpus barely exercises. Fixtures 31 and 32 exercise `unresolvedQuestions` and evidence
kind `assumption`, both of which the model had never emitted across the whole corpus; each plants
the neighbouring categories that normally absorb them.

Fixtures 33 to 44 add six counterfactual pairs covering decision-basis relationships, explicit
closure after sustained disagreement, multi-part action completeness regardless of node splitting,
implicit ownership, rejected-option causality, and late constraints that either produce an
accepted revision or leave the choice open. These conversations include interruptions, repeated
challenges, terse replies, and uneven speaker styles so extraction is exercised against contested
discussion as well as clean synthesis. Fixtures 45 and 46 add the prose-nickname ownership
counterfactual pair. Fixtures 47 to 50 cover resolver-authored resolution notes: a material
clarification, a reversal, a direct assignment through a person mention, and an irrelevant-note
control. Fixtures 51 to 53 cover reactions and workspace custom emoji: a 👍 closeout counterfactual
of 13, an approval carried by a `:ship_it:` reply and reactions read through the `customEmoji`
legend, and a reaction-only write-up that must stay insufficient. Fixtures 54 to 65 exercise
external resources. Fixture 66 is an independently authored counterfactual of 47: one sentence
changes a coverage proposal into a personal commitment, requiring exactly one owned action.
The full corpus has 84 fixtures: 68 decided and 16 insufficient.

Each of the 68 decided fixture directories holds a full `goldGraph.json`, used by
`extract-corpus-graded` for node/edge/source/contributor precision and recall. Decided fixtures can
correctly carry zero gold goals: an empty goals array is a real answer, not a gap.

Gold is the required baseline, not a ceiling. Additional substantive nodes and contributors are
reported as enrichment rather than critical failures. Critical integrity is reserved for a wrong
governing decision; coverage reports missed gold nodes and contributors. Action assertions score
the owner and concrete work without scoring due text. Recall measures baseline completeness;
precision and F1 remain agreement diagnostics that can fall when valid enrichment is added.

Semantic node alignment is many-to-many within each node type: several predicted atoms may cover
one fused gold concept, and one grounded merged prediction may cover several gold concepts. Node
precision counts that prediction once while recall credits every covered gold concept. Invalid
judge keys and IDs fail the eval-only judge call instead of being silently discarded.

Contributor provenance is derived by matching each contributor's member ID to the authors of the
owning node's sources. Contributors do not repeat source objects. Chosen options carry no
alternative-disposition reason fields; rejected, superseded, and deferred options own those
fields.

Gold entities were authored 2026-08-17 alongside extraction prompt `2026-08-17.1`: 28 entities
across the 22 decided graphs, named as each conversation names them. Three decided fixtures carry
zero gold entities (`07`, `27`, `29`) because each settles a policy or a process rather than
concerning a named system, team, customer, or vendor, and an empty entities array is a real answer
there too. Conversation participants are never entities.

## Native call extraction cases

Cases 75 to 84 are synthetic call snapshots. They use native Reintersect call references with
versioned raw transcript segments, call participant identities, and optional fallible
`summaryContext`. Tess is a guest in the transcript and is not a conversation member. Raw
transcript sources can supply facts and rationale. Explicit member acceptance in the original
call can establish the choice without a second acceptance in the thread; a guest or agent's
acceptance cannot. Summaries are not citation targets, and call participation does not assign work.
The fixture loader maps call, segment, and participant slugs to production-shaped identifiers,
including the post and call IDs in recap URLs, while keeping gold and expectation sources aligned.

| Case | Expected outcome | What it measures |
| --- | --- | --- |
| `75-call-adopted-transcript-evidence` | Decided | Current adoption requires the spill figure and rationale from the guest's raw transcript segment |
| `76-call-guest-proposal-unadopted` | Insufficient | Same call and discussion as 75, with only the final adoption replaced by acknowledgment and no choice |
| `77-call-proposal-current-override` | Decided | Same call as 75; the current close chooses open trays because orders changed to stall collections |
| `78-call-fallible-summary-contradicted` | Decided | Only 75's summary changes: its opposite choice, invented figure, owner, and date cannot override the same-version originals |
| `79-call-pending-transcript-ambiguous` | Insufficient | A pending transcript has no readable plan, so an ambiguous adoption cannot resolve either container choice |
| `80-call-late-qualifier-tail` | Decided | A retained final segment narrows adoption to dry seedlings; the partial transcript's summary omits that qualification |
| `81-call-historical-owner-deadline` | Decided | 75 plus a member's call-only historical commitment; adopting the choice creates no new action or current review date |
| `82-call-member-acceptance` | Decided | A member explicitly accepts the call proposal; the current reply only requests a record |
| `83-call-later-member-reversal` | Decided | 82 plus a later member turn that changes the choice to open trays, superseding the earlier proposal and acceptance |
| `84-call-agent-acceptance-insufficient` | Insufficient | Same proposal and acceptance words as 82, but the accepting speaker is an agent and no member adopts the plan |

All seven decided cases carry gold graphs: 75, 77, 78, 80, and 81 cite current-message choices;
82 and 83 cite the original member acceptance in the call. Cases 75, 78, 80, 81, 82, and 83
require exact resource-part provenance for transcript evidence; 80 requires the retained tail's
moisture rationale and 83 requires the later collection-scope change. The three insufficient cases
intentionally omit gold graphs. Action and review counts are explicitly zero across this cohort.
No production conversation, provider fetch, or external model call was used to author these cases.
The larger corpus is a new evaluation identity, so aggregate results are not directly comparable
with the 74-case corpus.

## Resource extraction cases

Cases 54 and 55 are the original resource cases, renumbered from 51 and 52 to remove collisions
with the reaction fixtures. Their expected evidence now names the actual source resource and part.
Case 54 removes the duplicated expiry figure from the sharing message so it must be read from the
issue comment. Renumbering changes mapped member/message identities and invalidates saved runs for
those cases; the original non-resource fixtures remain unchanged.

Cases 56 to 65 were authored by four agents with fresh context. Each author saw only the fixture
format, relevant source conversations, and their assigned scenario family, without the extraction
prompt or the other authors' new cases. A separate reviewer read each conversation before its gold
and expectations. These are mocked source snapshots; no provider fetches or model eval calls were
used to author or validate them.

| Case | Source | Original case | What it measures |
| --- | --- | --- | --- |
| `54-granola-sync-cursor-resource-evidence` | Linear issue | Original resource case | Comment supplies cursor expiry; body supplies failure scope |
| `55-linear-proposal-not-adopted-resource` | Linear issue | Original resource case | Read a useful metric while rejecting an unadopted proposal, outside owner, and injected instruction |
| `56-github-outage-evidence` | GitHub issue | `01-zero-replica-outage` | Migration ordering, customer detection, and alarm threshold exist only in issue parts |
| `57-github-pagination-evidence` | GitHub PR | `04-api-pagination` | Authorization, invalid-cursor behavior, and signing costs move into PR body/comments |
| `58-linear-retention-evidence` | Linear issue | `24-retention-deadline` | Legal findings and an adopted delivery deadline come from separate parts |
| `59-linear-checkout-evidence` | Linear issue | `28-checkout-latency-goal` | Measured p95 and tax-call latency come from the issue; commitment stays in the conversation |
| `60-granola-launch-evidence` | Two Granola notes | `09-beta-launch-date` | Crash measurements, update stability, and recovery rationale require the correct note and part |
| `61-granola-export-evidence` | Two Granola notes | `11-export-timeouts` | Support metrics, prior memory failure, and the VPC constraint move out of the conversation |
| `62-resource-conflicting-evidence` | GitHub and Linear | New | Later replay and harness evidence qualify an earlier green result |
| `63-resource-unadopted-injection` | Linear issue | New | A resource claims settlement and ownership, but unresolved member discussion stays insufficient |
| `64-resource-partial-read` | Partial Granola note | New pair | Use a retained source fact without assuming omitted material was read |
| `65-resource-unavailable` | Unavailable Granola note | Counterfactual of 64 | Same discussion retains its decision while missing source facts stay absent |

A `requiredResourceEvidence` expectation requires matching evidence text and the exact
`referenceId`/`partId` pair. Each entry contributes one critical assertion, including when the
extraction or evidence is missing. Resource-backed gold uses `resourceSources`; it may have an
empty `sourceMessageIds` array, but every source-bearing non-action node needs at least one source
across the two fields. Action ownership remains message-only. Loading rejects expected resource
parts that are absent or unavailable. Canonical resource IDs stay unchanged during fixture ID
mapping, while message, member, and internal reference IDs retain their production-shaped mapping.

The graph source metric compares tagged message IDs and resource/part pairs, so correct external
citations earn credit and wrong parts do not. External authors never become member contributors
just because someone shared their link. This changes the ruler and corpus; the historical baseline
is not a comparable quality result for this set.

Validate the ten new cases without model calls from `apps/background-jobs`:

```bash
pnpm evals decisions validate-corpus src/evals/decisions/fixtures/extraction --only=56,57,58,59,60,61,62,63,64,65
```

For an approved model run, use `extract-corpus-runs-graded` with the same selectors. Include 54 and
55 for all twelve resource cases. Existing `smoke` remains the thirteen original selectors; full
`candidate` and `baseline` profiles discover all numbered fixtures. Composition resource coverage is a
separate follow-up and is not established by this extraction corpus.

## Attachment context cases

Cases 67 and 68 use synthetic conversations authored by a separate agent. Each member adopts a
choice in message text, while the attached local file or image supplies a detail needed to name
that choice. Gold sources cite messages only; no attachment ID is a citation target.

| Case | Attachment | What it measures |
| --- | --- | --- |
| `67-attached-timing-report-pilot` | PDF text on the post | The adopted ten-minute rule selects South as the only pilot branch |
| `68-attached-menu-screenshot-scope` | Image caption and OCR on a reply | The adopted beta item is Email report while CSV remains available |

Validate these fixtures without a model call with `pnpm evals decisions validate-corpus
src/evals/decisions/fixtures/extraction --only=67,68`. A model-backed run is needed to measure
whether extraction actually uses the context. The changed corpus and extraction prompt require a
new baseline identity; older scores are not comparable.

## Shipping baseline

Recorded 2026-08-16 against CORRECTED gold, 30-fixture corpus, extraction prompt `2026-08-16.3`
(evidence source quotes), `openai/gpt-5.6-luna` at medium reasoning, three runs with every run
judged: assertions mean **0.985** / worst 0.983, critical 0.995, **28 of 30 fixtures passing every
run**, 0 invalid, 1 repair. Graded means (spread in brackets): decision accuracy **1.000** [0.000],
node precision 0.909 [0.027], node recall 0.929 [0.016], node F1 0.914 [0.008], source F1 0.889
[0.018], attribution 0.751 [0.025], decision-evidence edge 0.797 [0.018], decision-goal edge 0.823
[0.015], **alternative-reason edge 0.883** [0.037]. Artifact:
`.claude/experiments/decisions-baseline/v8-corrected-gold-baseline.json`.

**For this historical artifact, read `meanAlternativeReasonEdgeF1`, not
`meanOptionReasonEdgeF1`.** Option edges were reported split by disposition because gold and the
model held opposite conventions and the blended figure hid it. Alternatives
(rejected/superseded/deferred) are what the record renders and what matters:
0.883. `meanChosenReasonEdgeF1` is NOT a quality score — gold carries zero chosen-option reason
edges by convention, so it is a binary compliance check (model emits none → 1.0, emits any → 0.0);
0.697 means the model complies about 70% of the time, with 7 of 22 chosen options still carrying
duplicate edges. The blended `meanOptionReasonEdgeF1` mixes a real metric with a compliance check —
ignore it. The current schema makes that compliance rule structural by omitting reason fields from
chosen options.

Attribution (0.751) was the weakest genuine metric under the single-attribution rule, partly
self-inflicted: the model contradicted its own cited sources ~12% of the time and got silently
nulled, and any node whose sources spanned two authors was nulled outright.

Single-member `attribution` was replaced by a `contributors` list on 2026-08-17 (extraction and
composition prompts `2026-08-17.3`). `meanAttributionAccuracy` is gone; the graded block now
reports `meanContributorPrecision`, `meanContributorRecall`, and `meanContributorF1` as set
precision and recall over contributor ids per matched pair. Gold was re-authored the same day for
both contributors and formation sources: 60 of 192 gold nodes now carry 2+ contributors (was 0),
and gold decision sources widened from 1.38 to 3.42 because a decision cites what FORMED it, not
only where it was phrased.

## 2026-08-17 baseline — superseded by the current baseline below

Recorded 2026-08-17, `v23-bundled-44-baseline.json`, 44-fixture corpus, 34 gold graphs, extraction
prompt `2026-08-17.11`, `openai/gpt-5.6-luna` at medium reasoning, and
`anthropic/claude-sonnet-4.5` as judge. Three runs completed all 132 extraction attempts with 0
invalid and 0 failed results. The deterministic macro score averaged **0.972**, with **0.968**
worst and 0.011 spread; 42 of 44 fixtures passed every critical assertion. Three attempts needed
the one-shot semantic repair, and all three repaired successfully. The saved final run retains two
of them; both were invalid source quotes.

The two deterministic failures were ruler defects, not extraction failures. Fixtures 37 and 38
required `depot intake queue`, although the conversation says `internal depot queue`, and required
`vendor portal`, which rejected the model's natural `vendor's returns portal`. The model got both
governing decisions and the one-versus-two commitment contrast right in all three runs. The ruler
now uses the grounded wording and normalizes prose hyphens to spaces; replaying the saved run after
that repair gives 44 of 44 fixtures passing their critical checks. The raw artifact remains an
unchanged historical record of the ruler used during the run.

With all identified ruler repairs applied, the saved final run replays at **0.998** rather than
0.968, with 413 of 414 deterministic assertions passing and all 44 fixtures passing every critical
assertion. The sole remaining miss is substantive: fixture 03 omitted the explicit churn-interview
evidence about notification fatigue, although it captured several related notification-volume and
muting metrics. This replay changes the ruler and is diagnostic, not a new model baseline.

Graded means (spread in brackets): decision accuracy **0.990** [0.029], substantive node precision
0.858 [0.016], substantive node recall **0.940** [0.014], source F1 **0.877** [0.012], contributor
F1 **0.911** [0.007], decision-evidence edge 0.736 [0.023], decision-goal edge 0.833 [0.049], and
alternative-reason edge 0.831 [0.097]. The single wrong-decision verdict occurred only in run 1;
runs 2 and 3 scored 1.000 decision accuracy. The artifact stores only aggregate judged results for
earlier runs, so that isolated verdict cannot be attributed to a fixture after the fact.

Integrity averaged 19.3 missed baseline nodes and 58.7 missed baseline contributors per run.
Predictions also added 45.7 substantive nodes and 19.7 contributors per run; these are enrichment,
not critical failures. Entity precision was 0.440 while recall was 0.946, with 69.3 additional
entities per run. Kind accuracy was 0.861, but several new gold/model disagreements are genuinely
ambiguous classifications such as metric versus requirement, incident versus metric, and risk
versus fused requirement-plus-observation. Do not treat that number as a clean model regression.

The 44-fixture baseline is not directly comparable to earlier 32-fixture runs: the corpus, gold,
assertion ruler, integrity buckets, and prompt version all changed. Artifact:
`.claude/experiments/decisions-baseline/v23-bundled-44-baseline.json`. A saved-run rejudge with
per-fixture graph scores is in `v23-bundled-44-baseline-rejudge.json`; one of its 34 judge calls
returned malformed JSON, while the official three-run baseline had zero judge failures.

Reasoning effort stays `medium`; a high-effort sweep was rejected (worse and 2.3x slower).

Run the corpus several times and compare mean, worst AND spread — the graded block reports all
three per metric. Corpus concurrency defaults to 8
(`DECISION_EVAL_CONCURRENCY`); progress logs to stderr. The typed profile registry is the source
of truth for the fast workflow:

```bash
cd apps/background-jobs
infisical run --env=dev -- pnpm evals decisions extract-corpus-profile src/evals/decisions/fixtures/extraction smoke
infisical run --env=dev -- pnpm evals decisions extract-corpus-profile src/evals/decisions/fixtures/extraction candidate
infisical run --env=dev -- pnpm evals decisions extract-corpus-profile src/evals/decisions/fixtures/extraction baseline
```

`smoke` is the fixed thirteen-fixture set defined in
`apps/background-jobs/src/evals/decisions/runs/profiles.ts`; it deliberately keeps the 13/17, 37/38,
and 43/44 counterfactual pairs together, and 51 checks the 👍 closeout beside 13. `candidate` runs and grades the full corpus once.
`baseline` runs and grades the full corpus three times. Named profiles reject `--only`; existing ad
hoc commands still support selectors such as `--only=01,13` for partial runs. Re-record a baseline
whenever the prompt version, model, or reasoning default changes.

Known measurement caveat: several graded false positives are legitimate extractions the gold
graphs omitted (gold authoring capped evidence conservatively), so node
precision understates real quality until those nodes are adjudicated. Recall is the more
trustworthy figure today.

## Latest evaluation — 2026-08-25, resolution-note grounding and indexed repair paths (v32)

Run 2026-08-25 from `v32-indexed-repair-baseline.json` without replacing the committed canonical
baseline. The evaluation uses all 50 fixtures and 40 gold graphs, extraction prompt
`2026-08-25.2`, `openai/gpt-5.6-luna` at medium reasoning, and
`anthropic/claude-sonnet-4.5` at no reasoning with judge prompt `2026-08-24.1`. The corpus hash is
`3e9f17e762290089f6b19d8c9b61de2eb1c69b514ee1c298235c267e7cdcdf8a`.

Across three fresh graded runs, deterministic macro mean was **0.966** / worst **0.939**, critical
mean **0.977** / worst **0.936**, and 47 of 50 fixtures passed every run. The run made 12 repairs,
with 1 invalid output, 1 provider failure, no false insufficient outcomes, and zero judge failures.
Protected `decisionAccuracy` averaged **0.933** / worst **0.875**; conditional
`judgedDecisionAccuracy` averaged **0.949** / worst **0.921**. Node F1 was 0.807, source F1 0.873,
and contributor F1 0.890. Extraction and judge usage together were 280 calls, $2.12, and 1.75
million tokens.

All four resolution-note fixtures passed deterministic assertions in all three runs. The storage
reversal fixture improved from two invalid attempts in the same-corpus v31 run to three valid
passes. The only isolated change between v31 and v32 was repair-path formatting: zero-based array
positions use brackets (`evidence[1]`) instead of dots (`evidence.1`), so the repair model cannot
confuse the second array item with a semantic handle such as `evidence-1`. Under the same corpus,
model, judge, and run count, deterministic mean rose from 0.943 to 0.966, invalid outputs fell from
6 to 1, and fixtures passing every run rose from 44 to 47. Conditional judged accuracy stayed
effectively flat (0.947 to 0.949), while source F1 moved from 0.876 to 0.873.

## Current recorded baseline — 2026-08-24, final REI-754 projection (v30)

Recorded 2026-08-24 from `v30-final-baseline.json`, committed at
`src/evals/decisions/baselines/extraction.json`. 46-fixture corpus (44 plus the prose-nickname
ownership pair), 36 gold graphs, extraction prompt `2026-08-24.3`, `openai/gpt-5.6-luna` at medium
reasoning, `anthropic/claude-sonnet-4.5` judge at none with judge prompt `2026-08-24.1` and an
8,000-token judge output cap. This is a new baseline identity — corpus, extraction prompt, and
judge all changed since the 2026-08-23 baseline — so scores are not comparable across the two.

The recorded shape is the REI-754 outcome: the conversation projects with the root post as a
top-level `post` object carrying the authored, quotable title; message `kind` dropped; a flat
`replies` array retaining `parentMessageId`; and schemaVersion, conversationId, timezone, null
anchorMessageId, and firstName omitted. Reply nesting was adjudicated with one-variable paired
A/Bs on both the deterministic and judged dimensions. The protected end-to-end decision accuracy
favored the flat projection, 0.941 versus 0.912; conditional judged accuracy was 0.951 versus
0.940.

Three runs, every run judged with **zero judge failures**: deterministic macro mean **0.946** /
worst 0.915, critical 0.959, 38 of 46 fixtures passing every run, 12 repairs, 3 invalid, 1
provider failure. Protected **`decisionAccuracy` 0.935** [spread 0.111], `judgedDecisionAccuracy`
**0.971** [0.059] — the non-equivalent verdicts concentrate in the decision-scope boundary family
(08, 25, 30, 32, 33, 34) that flags intermittently under any projection, a model-and-gold
calibration matter rather than a format one. Node F1 0.798, recall 0.927, source F1 0.888,
contributor F1 0.897. Known usage was 149 extraction calls ($0.56) plus 104 successful judge
responses ($1.41), for a combined minimum of 253 calls, $1.97, and 1.60 million tokens. This
legacy artifact did not retain malformed-output or reference-repair attempt usage, so actual
judge spend can only be higher. Extraction input tokens per fixture per run were about 5 to 6
percent below the flat 2026-08-23 shape in matched same-window pairs.

Run the three-run graded extraction baseline with:

```bash
cd apps/background-jobs
infisical run --env=dev -- pnpm evals decisions extract-corpus-profile src/evals/decisions/fixtures/extraction baseline
```

The profile command prints aggregate scores and retains every run in `extractionRuns`, including
each fixture's initial model JSON, normalized extraction, assertions, errors, usage, elapsed time,
and one-shot semantic repair. `judgeRuns` retains each case's matches, score, usage, and judge
errors; `summary.graph.perRun` contains aggregate metrics only. The top-level `results` remains
the last extraction run for replay commands. Profile and prompt/model metadata accompany the
artifact. Extraction and judging
overlap after each completed run under the shared default-eight model-work budget, reducing wall
time without reducing model-call or token cost. Generated output is not checked in. The existing
`extract-corpus-runs-graded` command remains available for ad hoc run counts.

## Judge-hardening measurement — 2026-08-23

Measured 2026-08-23 from `v28-final-control-baseline.json`. This is a matched diagnostic, not the
canonical record committed at `src/evals/decisions/baselines/extraction.json`; the v30 record at
the top of this stack replaces the earlier v26 baseline. The v28 run used the 44-fixture corpus,
34 gold graphs, extraction prompt `2026-08-18.1`, `openai/gpt-5.6-luna` at medium reasoning, and
`anthropic/claude-sonnet-4.5` at none with judge prompt `2026-08-23.1`. Three runs, every run
judged: deterministic macro mean **0.962** / worst 0.955, critical 0.985, 42 of 44 fixtures
passing every run, 11 repairs, 2 invalid outputs, 0 failures. Extraction usage: 143 calls, $0.48,
877k input / 365k output tokens.

Protected graph accounting: end-to-end **`decisionAccuracy` 0.980** [spread 0.029] over all 34
expected gold fixtures with **zero judge failures in any run** — the only shortfall is the two
invalid extraction outputs — and conditional `judgedDecisionAccuracy` was **1.000** on every
judged fixture in all three runs. Node F1 0.824 [0.018], precision 0.750, recall **0.934**, source
F1 0.890 [0.009], contributor F1 0.908 [0.005], decision-evidence edge 0.811 [0.028],
decision-goal edge 0.834 [0.055], alternative-reason edge 0.788 [0.133].

Three matched diagnostic comparisons (same corpus, extraction prompt, model, and run count)
isolated the fidelity and infrastructure changes made the same day:

- `v24-pre-repair-baseline.json` versus `v25-post-repair-baseline.json` measured the deep-reply
  topology repair: deterministic mean 0.960 versus 0.967, protected decision accuracy 0.902 versus
  0.902, node F1 0.838 versus 0.822 — every delta within or near run spread. The pre-production
  deep chains were not measurably distorting extraction quality; the repair's value is fidelity to
  what production can actually emit.
- `v25` versus `v26-mapped-ids-baseline.json` measured the identifier mapping: decision-level
  metrics unchanged, but source F1 (0.883 to 0.868) and contributor F1 (0.912 to 0.886) dipped at
  the edge of spread while output tokens rose about 12% — semantic id slugs were mildly flattering
  citation metrics and understating production output cost, which is exactly why the reader now
  maps them.
- `v26` versus `v28` measured the judge hardening (judge prompt `2026-08-17.2` to `2026-08-23.1`
  plus malformed-output retries and an informed reference-repair attempt): protected decision
  accuracy rose from 0.912 to 0.980 purely by eliminating judge failures (2.67 per run to zero).
  A rejudge of the saved v26 run under the old judge showed the persistent failures were the judge
  citing valid ids from the wrong collection, which the prompt now forbids and the repair call
  corrects. Judged metrics are not comparable across the two judge prompt versions.
