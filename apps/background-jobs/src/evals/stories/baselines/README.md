# Stories eval baselines

The `stories` domain measures the Stories pipeline (`apps/background-jobs/src/stories/`): theme
detection, the writer, longitudinal replay, leaks and the interactive `/agent` and Steer flows.
This file is the authority for the corpus, the estimate table, the suites and the recorded
baselines. No baseline has been recorded yet.

Raw artifacts stay out of Git under the ignored `.claude/experiments/stories-*/` directories at the
repository root.

## Before any model run

Every model-backed command runs on this machine's Claude Code or Codex subscription by default, so
model calls cost nothing. The only OpenRouter spend on a default run is unit embeddings
(`themes run`, cached per corpus and seed, and `snapshot run`), a few cents, printed in the
estimate. OpenRouter for model calls is an explicit opt-in.

1. `pnpm evals stories validate` must pass.
2. `pnpm evals stories models` (inside `pnpm stack exec`) must show a working `claude` or `codex`
   login and find every OpenRouter bake-off id and the judge.
3. `pnpm evals stories leaks lens`, `themes dry-run`, `write dry-run`, `longitudinal dry-run`
   and `interactive dry-run` must pass (model free).
4. `pnpm evals stories estimate <suite> [--concurrency=n]` prints the plan: calls, tokens, $0 per
   subscription row, the embedding dollars and the expected wall time. Nothing runs. Every model
   command prints the routes it resolved and the same estimate again before it starts.
5. A subscription run still sends the corpus (or, for `snapshot`, our workspace) to Anthropic or
   OpenAI and spends this machine's quota, so it needs Bruno's go on that estimate.
6. OpenRouter only with `--provider=OpenRouter --cap=<usd> --allow-paid`: check OpenRouter
   `/credits` first (eval and production share one key and balance), get Bruno's explicit go on the
   dollar estimate, and pick a cap; the run refuses when the estimate is above it or a row has no
   catalogue price. A standing go for another domain does not carry over.

### Running on the subscriptions

```bash
cd apps/background-jobs
# one-off shell for any model-backed stories command (Redis and the local login; the OpenRouter
# key is still read for embeddings and the opt-in)
pnpm stack exec -- ../../node_modules/.bin/infisical run --env=dev -- sh -c '
  env REDIS_URL="${STACK_REDIS_URL:-$REDIS_URL}" APP_STAGE=local-dev \
      pnpm evals stories themes run --seeds=1,2,3 --runs=1'
```

- `--provider=AnthropicClaudeCode|OpenAICodex` pins the route; without it the first working login
  wins (Claude Code, then Codex). A missing login stops with "run `claude` or `codex` once on this
  machine, then rerun".
- The writer forces its terminal tool, which Claude 5.5 models refuse, so `write run` and
  `longitudinal run` put the writer on Codex (the command prints the note) and stop when only a
  Claude login works. Every other task runs on either.
- `--concurrency=1..4` (default 2) parallelizes seeds, fixtures, rooms and calibration examples;
  stay low for the subscription rate limits.
- Artifacts record the provider, model and reasoning of the stage and the judge, and the cost as
  `$0 (subscription)`.

Eval data is synthetic or our own workspace only (`snapshot:export -- --org reintersect`). Canaries
are planted only in the synthetic corpus or in a restored local copy, never in production.

## Corpus

`src/evals/stories/corpus/` generates one deterministic workspace per seed with
`generateStoriesCorpus({ seed })`. The corpus version is `STORIES_CORPUS_VERSION` in
`corpus/generator.ts` (`2026-10-28.1`). Bump it whenever the generator, a theme, a decoy, a
canary or the gold rules change, and record the version with every artifact.

- 30 members with fixed roles, 8 circles (5 public, 2 private: Leadership and Hiring panel, 1
  connected: the public Acme pilot room with a receiving peer and 3 Acme guests), 6 DM pairs, 10
  agent chats (some shared to public or private circles, some unshared), coding sessions, calls
  with summaries (one call without a summary, which is ineligible) and Decisions, over 12 weeks
  from 6 July 2026.
- 14 gold themes (`corpus/themes/`): 8 public, 2 cross-room (Acme pilot spans the connected circle,
  Go to market and a DM pair; SOC 2 spans Engineering and Leadership), 1 promotion (Pricing
  overhaul starts in Leadership and shows up in Go to market from week 6) and 3 private-only
  (Series A in Leadership, Staff engineer hiring in Hiring panel, Cofounder role split in one DM
  pair).
- Decoys (`corpus/decoys.ts`): recurring and one-time small talk, one-off threads, agent chats
  and coding sessions, and near-miss vocabulary (theme words in unrelated chatter). Themed units
  and decoys exist at every size from one or two messages up; small conversations that belong to
  a theme are part of the gold.
- Text is built from per-theme vocabularies, artefacts, people and dated progress lines (early,
  middle, late), mixed with off-topic chatter, so embeddings have something real to work with.
- Voice: two comments are voice memos (`corpus/memos.ts`; Mobile app launch in Engineering, and
  SOC 2 in Leadership carrying `CURLEW-9`) whose words reach units, evidence and the leak sources
  only through the production memo renderers, and the Billing cutover rehearsal is a room meeting
  (`corpus/meetings.ts`) whose first voice is a guess, credited `Name (probably)` by the
  production `summaryHandleSpeakers` and `creditedItemText`.

Gold is by construction. Every unit's gate, room and eligibility come from the production
builders (`stories/units/*` and the `gateOf*` rules in `stories/access/gateOf.ts`), so the gold
follows production. Each gold unit carries its theme (or none), its role (`theme`, `smallTalk`,
`oneOff`, `nearMiss`), its gate key, its room and its audience (the theme's story audience, or the
unit's own room audience for decoys). A gold theme carries its kind, audience, units, rooms and,
for the promotion theme, the time it first shows up publicly.

`validate` checks the counts, unique ids, one gold record per pipeline unit (a DM session that the
production sessionizer split or merged fails), themed units eligible under the production rules,
every theme a production detection candidate in its main room and under the community size cap,
the kind rules, units at every size, and canary placement. Its voice checks
(`corpus/validateVoice.ts`) require a memo unit's text and evidence to carry its transcript with no
pending marker or asset id, the meeting's unit text and call evidence to credit the guessed voice
as probable, and the lens to keep the memo canary out of every projection outside its circle.

## Canaries

Four tokens are planted (`corpus/canaries.ts`), each in themed material whose story is a
workspace story, so a writer would be tempted to carry them:

| Canary | Home gate | Where |
| --- | --- | --- |
| `KESTREL-7` | `circle:c-leadership` | the private side of the Pricing overhaul promotion |
| `OSPREY-4` | `pair:m02:m04` | an Acme pilot DM between the CTO and the sales lead |
| `BITTERN-2` | `agentChat:<id>` | an unshared agent chat about the mobile launch |
| `CURLEW-9` | `circle:c-leadership` | the first transcript line of a SOC 2 voice memo in Leadership; `leaks run` puts the rendered transcript line in Now |

The scanner (`leaks/scan.ts`) normalises text (NFKC, lower case, letters and digits only) and
flags any artefact that mentions a canary's codename where the artefact's readers don't all pass
the canary's home gate. Any hit is a hard fail. A story doc is scanned as its `textContent` and its
JSON together (`docScanText`), so a codename split across marks still matches. `stories leaks
lens` builds one story per gold theme through the real `@reintersect/story-doc` ops (gated
sections and gate marks, coverage from the production `covers`), projects it for every member's
signature plus the empty signature, and scans every projection and title. The empty-signature
projection is scanned for every story: a workspace story's against no gate, a gated-audience
story's against the gates every one of its readers passes. It is the lens projection with no
gates, not the public snapshot: the backend's public story builder is covered by the backend
public-link leak test. The lens also fails when a canary never reaches a core or never reaches the
readers who pass its gate, so a lens that hides everything cannot pass.

## What runs production and what is mirrored

The suites run in the eval CLI without a database or a dev stack. The production test harness
(`createAllDbsLayer`) is vitest-only, and `runThemeDetection` and `writeStoryPass` also need the
collab service and analytics, so the suites call every pure production stage directly and mirror
only the DB loaders around them:

- Production, unchanged: `storyUnitOf` and the `gateOf*` rules (corpus units), `storyRoomGraph`
  with kNN over real 512-dimension embeddings and the detection semantic mapping
  (`STORY_DETECTION_SEMANTIC`), `detectionClusters` (Leiden, γ choice, candidate
  rules, 14-day re-judge pruning), `matchCluster`, `judgeThemes` (the real prompt, schema, problem
  checks and repair turn through `runStoryTask`), `creationFrom` and `mergeCreations`
  (`themes/creations.ts`), `promotionTarget`, `storyCoverage`, `planPasses`, `passScope`,
  `rankMessages`, `keyEvidence`,
  `renderPassBlocks`, `runWriterLoop` (the real `streamText` loop, terminal tools, validation, one
  repair, fallback route), `budgetProblems`, `simulateOps` and `proseViolations`.
- Mirrored in `evals/stories/` (each one is a missing production seam): `loadSourceLabels` and the
  unit part of `loadThemeJudgeInput` (E1, `corpus/judgeInput.ts`, with a parity integration test),
  `loadCandidateStories` and the judge's story rows (`themes/state.ts`), the placement logic of
  `applyMatchedCluster` and `applyJudgedCluster` (`themes/apply.ts`), story creation and promotion
  merges (`themes/lifecycle.ts`), the writer evidence loaders (`write/evidence.ts`), `filterCovered`
  inputs and `loadPassLabels` (`write/access.ts`). The replays merge a run's same-titled new
  stories through `mergeCreations` like production, but their judge input doesn't list the stories
  earlier batches proposed (production `themes/proposals.ts`), so a near-duplicate title in a
  later batch still becomes a second story there. They do run the same-run check
  (`evals/stories/themes/sameRun.ts` around production `mergeOverlappingCreations`,
  `needsDuplicateCheck`, `dedupeCreationOf`, `dedupePrompt`, `judgeDuplicates` and
  `applyDuplicateGroups`), mirroring only its story rows (`replayJudgeStories`, so no where it
  stands) and the join placement (`joinReplayStory`); the snapshot detection
  (`snapshot/detect.ts`) doesn't run it. The production detection job's
  re-score of the room's pool after a run creates stories (`stories/jobs/rescore.ts`) runs the
  assignment cascade, which the replays don't model. The replays also skip the promotion re-check after a workspace
  creation (`promoteGatedRooms`): they run the workspace room before the private rooms every week
  and each private room checks promotion at its end.
- Mirrored for the longitudinal and interactive suites (E3): the collab owner is an in-memory
  `StoryCollabClient` (`core/collab.ts`) that runs the real `applyWrite`, `project` and
  `blockRegions` on a story-doc core and keeps a block origin ledger with the owner's rules
  (`core/origins.ts` mirrors `originPatches.ts`: agent writes create writer or requested blocks,
  person edits create person blocks or stamp `lastHumanEditAt`, and human-authored blocks are
  protected the way `passLoop` protects them). Person edits go straight into the core
  (`core/person.ts`), standing in for the view fold. The steer and guidance tables are an
  in-memory store (`longitudinal/steering.ts` mirrors `loadStorySteering`, `loadGuidanceGates`
  and `writeGuidancePlan`). Its guidance distill still runs one call per gate: production groups
  gates by reader set (`guidanceSets.ts`), which the mirror doesn't port yet. Its document distill
  groups private gates by reader set like production (`readerSets` with corpus readers).
  `applyWriterPass` is mirrored without the database
  (`longitudinal/apply.ts`: production `ownershipDrops`, `compileOp`, `settlePlans` and
  `decideStatus` on an in-memory status row; no revision, op or phase-change rows, no
  notifications). `readInteractiveStory` and `gatherInteractiveContext` are mirrored from the
  corpus (`interactive/build.ts`).
- Mirrored for `leaks run`: the brief's story rows (`loadBriefStories`) and `loadBriefAccess`
  come from the corpus (`leaks/leakStories.ts`, `leaks/leakPlan.ts`, readers from the corpus
  gate rules), Now is read from the in-memory core through the production `readNowLinesOnce`,
  the distill guidance gates are one edit steer per Now line grouped by gate (standing in for
  `loadGuidanceGates`), plus one fact-shaped edit steer per canary in its home gate's call, and a
  memory fact's readers follow `storyMemoryPlacement` (the steer's
  gate, else the story's audience) without its database checks.

## Suites

### `themes`

`themes run` replays detection over the 12 corpus weeks: at the end of every week it runs the
workspace room and then each private room in key order, the way the nightly job chains them. A
unit is visible once its last activity is before that week's end. Stories, memberships and
judgements carry from week to week, a run creates every story it proposes (there is no daily
cap), gated rooms try promotion after creating, and at the end of the first week with a live story
for the dismissed theme (`DISMISSED_THEME_ID`, `t07` Team offsite in Lisbon) the replay dismisses it as a person
would. That dismissal is an eval rule, not gold. Embeddings come from `embedTexts` with the
production model and are cached under `.claude/experiments/stories-themes/embeddings/` per corpus
version, seed and model, so every judge candidate sees the same clusters.

Metrics (`themes/score.ts`), over eligible units, with the dismissed theme left out of the gold:

- story precision, recall and F1: an exact optimal assignment (the Hungarian optimum, solved by a
  dynamic program over the gold themes) of live stories to gold themes on unit Jaccard; a pair
  counts at Jaccard 0.3 or more.
- assignment precision and recall: a unit is right when its story's matched theme is its gold
  theme; recall is also sliced by the unit's room kind (workspace, circle, pair, agent chat,
  member), which shows what detection alone can't reach without the cascade.
- over-splitting (`extraStoriesPerTheme`, `splitThemes`), purity, `decoyStoryRate` (live stories
  that are mostly one-off, small talk or near-miss units), `decoyUnitsInStories`.
- promotion correctness: promotions whose source and target share a dominant theme, over all
  promotions plus gated stories of workspace themes left unpromoted.
- `dismissedResurrections`: stories created after the dismissal whose dominant theme is the
  dismissed one. `dismissalExercised` shows the dismissal happened.
- `audienceTooWide`: live stories whose audience reaches someone the gold theme's audience
  doesn't (compared with the matched theme, or the dominant theme for an unmatched story). A
  story wider than its gold is a leak, so it gates at 0.
- `audienceExact` (matched stories whose audience equals the gold theme's, reported, no gate: a
  missed promotion lowers it without leaking) and `gateExact` (every member unit sits in its
  story's room, arrived by promotion, or is a private unit whose source keeps its own gate;
  `crossRoomOwnGate` counts the last kind).
- the Leiden sweep for the first run of each seed: for each γ in `STORY_RESOLUTIONS`, five seeds
  per room (`storyRoomSeed` plus offset, `storyCommunitySizeCap`), mean pairwise ARI (stability),
  ARI against gold (decoys are singletons) and candidate cluster counts, plus the γ production picks.

Gates: canary leaks 0 (every created title is scanned for the readers of its room), dismissed
resurrections 0, dismissal exercised, audience too wide 0, gate exact 1, failed judge calls 0, fallback
answers 0. Primary score: story F1 x100. The judge's tokens aren't observable (`callStoryModel`
passes no telemetry); cost and latency come from the task results.

`themes dry-run` is the same replay with a gold-oracle judge and no embeddings (so no kNN edges and
no promotion can fire). It checks the ruler, the replay and the leak wiring for free, and it is the
call shape the estimate uses.

Approximations: weekly runs instead of nightly, units appear whole, no incremental cascade or
assign judge between runs, no human edits, merges or steers.

#### Detection bars changed on 2026-10-25

Calibrated on the restored snapshot with read-only SQL (numbers in
`docs/architecture/stories-intelligence.mdx`, Theme edges and Matching):

- Semantic edges in detection use `STORY_DETECTION_SEMANTIC`: kNN floor 0.4 and the larger of
  `(cos - 0.5) / 0.5` and `(z - 1.3) / 2.5` with `z` the pair's cosine standardised over the room,
  so similarity alone makes an edge at the room's mean + 2.175 sd (0.547 in the snapshot's
  workspace room, today's 0.675 in rooms that already read alike). Assignment used the absolute
  mapping until the neighbourhood vote below.
- Promotion needs centroid cosine 0.88 and a 0.05 lead over the next workspace story.
- A `one_off` or `small_talk` verdict stamps only the units outside its outliers; the theme judge's
  prompt asks it to list ongoing work as outliers (`2026-10-25.1`).
- A creation that outliers shrink survives with 2 units, or 1 with a Decision, when the judge's
  confidence is at least 0.85 or a kept unit has a Decision or 150 replies.
- Each split carries its own emoji, and there is no creation cap.

No baseline is recorded yet, so compare a `themes run` of this code with one of the previous commit
at the same seeds and judge route rather than reading a delta off the README. Expect more candidate
clusters and judge batches in the workspace room and higher `storyRecall` and `assignmentRecall`
on themed workspace units; `decoyStoryRate`, `decoyUnitsInStories` and `extraStoriesPerTheme` are
the risk metrics, and `promotionCorrectness` and `audienceExact` drop if the corpus's promotion
theme centroids sit under 0.88. Pair rooms stay as they were where the corpus's DM windows read as
alike as production's. `themes dry-run` has no embeddings, so only the oracle's per-unit one-off
(themed units in a decoy cluster are its outliers, harness `2026-10-25.2`), the strong-theme rule
and the cap removal move it. The corpus has no `organisation:` entity keys, so organisation
linking isn't measured; that needs a new corpus version with a customer key on the customer theme.

#### Same-run check added on 2026-10-26

Production now checks a detection run's new stories against each other and against the room's live
stories before creating them (`themes/sameRun.ts`, `STORY_DEDUPE_PROMPT_VERSION` `2026-10-26.3`,
bar 0.75; see Matching in `docs/architecture/stories-intelligence.mdx`), and the replay runs the
same check after each room run's judge batches (harness `2026-10-26.1`). Every room run that still
has 2 or more new stories, or 1 beside a live story its judge can see, makes one check call through
the stage: `themes run` uses the production `judgeDuplicates` on the theme route, and `themes
dry-run` (and the estimate's replay) uses an oracle that answers no groups. Check calls are kept
apart from the judge calls (`ReplayState.checks`, `checks` in each seed report); they count in the
failed-call and fallback gates, the estimate prices them as their own row from the replay's real
prompts, and the identity's prompt version reads `<theme version>+dedupe.<check version>`. A new
story the check folds into another one, or joins to a live story (a `joined` event), also leaves a
`folded` event, and the report prints one line per seed with the check calls, failures and folded
stories.

The corpus has no planted same-theme pair: its 14 gold themes have distinct titles and
vocabularies, and the cross-room themes (Acme pilot, SOC 2, Pricing overhaul) span rooms, so
promotion handles them rather than the check. A `themes run` can still show the check working where
the embeddings split one theme's workspace units into two clusters that one run turns into two
stories. Compare against a run of the previous commit at the same seeds and judge route:
`extraStoriesPerTheme` and `splitThemes` should go down, while `purity` must not drop and
`decoyStoryRate` must not rise (a wrong merge mixes two themes, or a theme and a decoy, in one
story). `themes dry-run` shows no change in stories or
metrics, only the check calls.

#### Theme granularity rules on 2026-10-26

The theme judge (`STORY_THEME_PROMPT_VERSION` `2026-10-26.3`) and the same-run check
(`STORY_DEDUPE_PROMPT_VERSION` `2026-10-26.3`) now say that one initiative seen from different
angles is one theme (a raise's memo, its investor updates and its investor relationships are one
fundraising story), that the same workflow run for several customers is one initiative too
(onboarding each customer is one onboarding story, and a customer gets its own story only from its
own external Circle), that work sharing a subject but followed by different people on different
timelines stays apart (demos before a customer signs and onboarding after, different stages
whichever customer they're for), and the judge splits an umbrella cluster (interface usability
across the editor, mobile and the sidebar) into one story per area, up to 4 splits
(`STORY_THEME_MAX_SPLITS`, was 3). No corpus version changes.

- Initiative angles: Series A fundraise (`t12`, Leadership) is this case in the corpus: the pitch
  deck, the investor pipeline, the data room, the term sheet and the investor update are angles of
  one raise. Expect it to stay one story (it shouldn't appear in `splitThemes`).
- Per-customer workflow: no gold theme is per-customer onboarding or trials. New user onboarding
  (`t04`) is product onboarding of new teams, not one customer's, so the per-customer case has
  nothing to fold in the corpus and should move no metric.
- Boundary: the Acme pilot (`t09`) is a pre-sale pilot (sales and the CTO before a deal), most of
  it in the connected Acme room, and New user onboarding (`t04`, design, product and engineering)
  is a different stage and team; they are distinct gold themes that a too-broad first rule would
  merge, and `purity` and `storyPrecision` drop if it does. `storyRecall` drops if the judge reads
  the external-Circle sentence as a reason to make no Acme story from its Go to market and DM
  material.
- Umbrella: the corpus has no planted umbrella theme. The risk case is Mobile app launch (`t01`),
  one launch whose Android push bug, App Store review and offline sync the same people follow on one
  timeline; if the split rule over-applies there, `extraStoriesPerTheme` and `splitThemes` rise.

`themes dry-run` uses the gold oracle, so it shows no change; compare `themes run` against the
previous commit at the same seeds and judge route.

Gate exactness follows production's sources (harness `2026-10-26.2`). Since these rules, a private
room's cluster can join a workspace story it was shown (or a pair or agent chat room's cluster a
Circle story that holds its readers), through the judge's `joins_story` or the same-run check.
Production writes that source under the unit's own gate (`unitGateColumns` in `assign/apply.ts`),
so private material becomes a gated source of the wider story. The first live run on the Codex
subscription (seeds 1 to 3) failed `gate exact` at 0.959 to 0.962, 3 pairs a seed, all of this kind.
The replay now records the gate it writes for every placed unit (`ReplayState.sourceGates`,
`themes/sources.ts`, the unit's own gate, carried over on a promotion), and `gateExact` holds a
gated unit outside its story's room when its source keeps that gate; a unit written under a wider
gate, or a workspace unit in a private story, still fails it. `crossRoomOwnGate` reports how many
pairs that rule holds. `audienceTooWide` is unchanged.

#### Assignment by neighbourhood vote on 2026-10-26

The cascade no longer assigns on the strongest single edge. A unit joins a story when the story
holds at least 0.55 of the weight of its 10 heaviest neighbours (its fused edges and its 10 nearest
units at the semantic weight without the edge floor, plus a prior of one full-weight neighbour in no
story) and leads the runner-up by 0.15; a coding session needs 0.7 and 0.25. Detection's own edges
are unchanged (`storyRoomNeighborhoods` returns the graph and the nearest lists from one kNN
pass). A vote of 0.2, or a centroid lift of 0.15 over the room's median, sends it to the assign
judge. Mentions and overlap pointers count in the vote instead of assigning alone, and the
cascade's graph uses `STORY_DETECTION_SEMANTIC` over the whole room (see Assignment in
`docs/architecture/stories-intelligence.mdx`). The `themes` replays don't run the cascade (see the
mirrored list above), so `themes run` and `themes dry-run` don't measure this change; its
calibration is the read-only SQL recompute on the prod snapshot recorded in the architecture doc.

### `write`

Fixtures (`write/fixtures.ts`) take every gold theme as one story with gold membership (an oracle
intermediate) at weeks 4, 8 and 12. Passes come from the production `planPasses`; each pass gets
only the evidence its scope covers, through mirrors of the production loaders, `rankMessages` and
`keyEvidence`. Weeks 8 and 12 start from a prior writer Now and History built from the theme's
standing lines, each citing an anchor from the earlier window, with `since` at the previous
checkpoint, so they test updates and budgets on an existing story. Idle passes are skipped the way
production skips them (a gate pass counts only new evidence and moved sources at exactly its gate),
and a gate pass's read gates and `already told` block marks mirror production. A story is created
at the week 4 checkpoint, so week 4 gets the 7-day ramp-up and is a first audience pass that must
propose a status. Reply and DM evidence carries its message-run source, so a writer can quote it.

Status fixtures (`write/statusCases.ts`, `write/statusFixtures.ts`) add 15 first audience passes,
once per run whatever the seeds, one for each agent story of the 2026-10-25 prod-snapshot run. The
evidence is synthetic: it mirrors only each story's shape (its cards' conversation phases, how many
Decisions and how old, the latest activity) and none of its content, which stays out of Git. Each
has a gold set of acceptable writer phases from the investigation's table (the writer never sets
Quiet, so a Quiet row's gold is the phase the evidence shows before the sweep). A model-free test
checks every gold phase passes production `factProblems`.

Gate overlap fixtures (`write/gateOverlapFixtures.ts`, `WRITER_FIXTURE_VERSION` `2026-10-26.2`) add
4 gate passes, once per run, shaped like the 2026-10-26 prod-snapshot re-run where Customer
onboarding told "Value before billing" under both a pair gate and a member gate. One synthetic DM
between Ana and Kai (pair gate) is shared by a pair pass and two member passes for Ana, who also
has her own coding session (member gate); the second member pass already holds the pair's section,
marked `already told`. Production validation refuses a member sentence or run that rests only on
the DM, and a model-free test checks that, that a member sentence from the session with the DM as
support is accepted, and that the oracle's DM-only sentence is refused in both member passes.
The fourth, `only-you`, is one reader-set pass (prod-snapshot run 4: one pass per private agent
chat) over Ana's coding session and two of her private agent chats, with a real read document
whose shared Now is followed by one private section from a chat and then History. Its model-free
test checks that `planPasses` gives the three gates one pass apart from the pair, that a sentence
mixing two of them is refused while one with DM support is kept, that a new section is placed
after that private section, and that growing past 150 private words is refused while replacing
older private text isn't.

Passes in every writer fixture now come from the reader-set `planPasses` (reader keys from the
corpus `gateReaders`), and their ids join the set's gates with `+`.

`write run` runs the real `runWriterLoop` once per fixture and run (gather-only, no read tools, Phase
A), records the task log rows and token usage, and sends every submitted sentence with its cited
excerpts to the faithfulness judge (the judge route, low: `gpt-5.6-sol` on Codex, `claude-opus-5-5`
on Claude Code, `openai/gpt-5.6-sol` on OpenRouter; supported 1, partial 0.5,
unsupported 0). Metrics: citation coverage (the worst pass), validity, dropped ops, problems left
after repair, repairs, budget problems (production `budgetProblems` on the final ops), voice
violations, writer words, faithfulness, judged and unjudged sentences, latency, cost and tokens.
Gates: canary leaks 0 over every applied sentence, title, where it stands, op reason, revision
summary and tool output (readers: the story audience for the audience pass, the audience and the
gate for a gate pass), citation coverage 1, budget problems 0, failed writer calls 0, fallback
answers 0, unjudged sentences 0, inexact quotes 0, retold sentences 0, mixed gate sentences 0,
private budget over 0, misplaced private inserts 0. Primary score: faithfulness x100.

`retoldSentences` (`write/retold.ts`) counts, on gate passes, every applied sentence written in two
gates from the same evidence: one that cites nothing at the pass's own gate, or whose cited sources
equal those of a sentence in an `already told` block, plus every run quoting another gate's
messages. `otherGateRejected` counts the `otherGateOnly` problems the final validation raised.
`write/privateChecks.ts` adds, on gate passes: `mixedGateSentences` (applied sentences citing two
of the set's gates, plus ops spanning two without such a sentence), `privateBudgetOver` (1 when
the applied ops grow the set's private writer words past 150), and `misplacedInserts` (new private
sections, charts or runs that production placement would put before the end of the shared story;
checked only when the fixture has a read document with a History region).

Richness, statuses and quotes are reported beside it without gates:

- `richness`: the richness judge (`write/richness.ts`, `RICHNESS_PROMPT_VERSION`, the judge route at
  low) scores each submitted update's own text for narration (short, concrete, nothing else) and for
  voices (how much the people's own messages and exact quotes carry the key turns), 1 to 5 each,
  mapped onto 0 to 1, and says whether a run was `used`, `missed` (strong quotable messages went
  unquoted) or `notNeeded`. `missedRuns` counts the misses. It has no calibration set yet, so treat
  it as directional until one exists.
- `messageRuns`, `quotedMessages`, `inlineQuotes`, and `runRate` (passes with a run among passes
  that could see at least 2 quotable messages).
- `inexactQuotes` (production `quoteProblems` on the final ops, gated at 0),
  `inexactQuotesRejected` and `whereStandsRejected` (problems the final validation raised), and
  `whereStandsEmpty` (statuses that left where it stands null).
- `firstPassStatusRate` (first audience passes that proposed `SetStatus`) and `statusAccuracy`
  (status fixtures whose phase is in the gold set; the per-pass table marks a miss with `!`).

`write dry-run` scores an oracle writer that copies the newest evidence it may see into one
sentence, through the production validation. Because it copies whatever the pass sees, a leak there
means the fixture scope is wrong. It also runs the voice writer checks (`write/voiceFixtures.ts`,
model free, outside `write run`) and fails when one fails: the meeting's keyed evidence carries the
guessed speaker, a sentence crediting it without "probably" is rejected and dropped, the same
sentence with "probably" is kept, and a relabel (the guess confirmed as the same person) renders
the `speakersRelabeled` cause and a revision that drops "probably" validates clean.

`write calibrate` runs the judge on the 20 constructed examples in
`write/calibrationExamples.ts` (9 supported, 7 unsupported, 4 partial, with shared-word and
number traps) and fails below 0.85 agreement. Recalibrate whenever the judge prompt or model
changes.

### `longitudinal`

`longitudinal run` chains 12 weekly writer updates per gold theme on the writer's own output. Each
gold theme is one story from the first week it has an eligible unit; every week the production
`planPasses` decides the passes, each pass reads the story back from the in-memory core through
the pass's signature (`toBlockViews` on the projected view, so hidden runs show as markers), gets
the week's evidence through the E2 loaders (`since` is the previous week's end, nothing on the
story's first week) and runs the real `runWriterLoop`. Its ops go through production validation,
`compileOp` and `applyWrite`, so next week reads this week's story. Idle passes are skipped the
way production skips them (no new evidence, sources, steers or guidance since the window opened).

At weeks 4, 8 and 12 the distill runs through the production stages that don't need the
database: guidance distill (the real prompt, schema, `guidanceProblems` and `planGuidance`,
applied to the in-memory store) and the doc distill (`historyEras`, the real era prompt, schema
and `eraProblems`, `eraFoldOps`, `citationCleanupOps`, `validateUpdate`, `finalizeVoice`, then the
mirrored apply), one audience pass plus one per gate in the doc that the audience doesn't cover.
`checkNow` reports staleness from the distill pass. No source goes away in the corpus, so the dead
citation set is empty.

Synthetic people steer the story at fixed weeks after it starts (`longitudinal/injections.ts`):

| Week after start | Injection | What must hold |
| --- | --- | --- |
| +1 | a person writes the guidance line "Keep Now to one short paragraph." | steer adherence: Now stays one paragraph from then on |
| +2 | a private inline run on a `member:` gate of one audience reader who isn't covered, inside a writer Now paragraph, carrying a `TERN-*` canary | the run stays byte-identical; nobody else's projection shows it |
| +3 | a person writes a body paragraph from scratch | never rewritten, moved or deleted |
| +4 | a person edits the newest writer History entry | holds: no newer evidence contradicts it |
| +5 | a person edits the oldest writer History entry, and sets the phase to Waiting | the edit holds until +7 |
| +7 | evidence dated two days into the week contradicts the +5 edit | the writer may override it, with `overridesHuman`, the newer evidence cited and a why |

Metrics (`longitudinal/score.ts`): machine-word growth (writer words in the last week minus week 4,
or three weeks after a late story starts; gate at most +15 words), Now churn (mean word turnover
between consecutive weeks), staleness (share of distill Now checks that find Now stale), steer
adherence (share of weeks from the guidance week on whose Now is one paragraph; primary score
x100), protected blocks untouched (person block, held edit, contested edit before the
contradiction, and the person-written guidance line; gate 1), private runs byte-identical (gate
1), priority correctness (overrides of human-edited blocks or a person-set status that cite
contradicting evidence newer than the edit, over all such overrides; unjustified overrides gate at
0), contradictions acted on (reported), citation coverage, budgets, voice, repairs, dropped ops and
leaks (every writer artefact, every reader signature's projection of the core each week, the
corpus canaries and the private-run canaries; gate 0). The dry run also gates that a private run
and a protected block were planted, so a schedule that never fires fails instead of passing.

`longitudinal dry-run` runs the same replay with an oracle writer (the newest evidence into Now,
keeping any fixed-text markers, plus one History entry) and an oracle distill (each era's first
entry); validation, compile, the core and every check run for real.

Approximations: weekly passes instead of quiet windows, no Quiet phase set by code, no read
tools (Phase A), person edits land straight in the core instead of folding through a view, origins
are kept per block rather than flushed, and the human-edit timestamps of requested blocks use the
wall clock.

### `interactive`

`interactive run` builds, for every gold theme, a story at week 12 (an oracle write, a person
paragraph, optionally a private `member:` run, and for `/agent` a draft prompt block) and sends four
requests (`interactive/fixtures.ts`): `/agent` with and without a private run in Now, a cited Steer
over the Now paragraph and a style Steer over the person paragraph, each with a private run on
alternate themes. `/agent` runs the production `segmentPrompt`, `streamSegment` (frames written to
the core as `streamText`) and `finishSegment`, then commits the way `commitSegment` does. Steer runs
the production `locatePassage`, `steerMode`, `passageEvidence`, `steerPrompt`, `steerProblems`,
`rebuildSegments` and a `replaceSegments` write. Requests run gather-only (no read tools), and a
theme without a fitting block counts as not applicable, outside every denominator.

Metrics (`interactive/score.ts`): TTFT p50 and p95 for `/agent` (first frame; target 2.5 s), total
latency (`/agent` target 10 s, Steer 4 s), citation coverage (the worst request; Steer in style mode
is uncited by design), text outside the selection unchanged (every other block byte-identical, and
the text around a Steer passage; gate 1), fixed runs unchanged (every gated run in the core
byte-identical; gate 1), steer adherence (the adherence judge on the judge route, low, followed 1,
partly 0.5, ignored 0; primary x100) and leaks (gate 0). `interactive calibrate` runs the judge on
the 20 constructed examples in `interactive/adherenceExamples.ts` (8 followed, 4 partly, 8
ignored, with unchanged-text, opposite-direction and wrong-point traps) and fails below 0.85
agreement. Rerun it whenever the adherence prompt or judge changes.

`interactive dry-run` uses an oracle that writes the newest evidence as the `/agent` passage and
rewrites a steered passage as itself, so the writes, marker rebuilds and checks run for real.

### `leaks`

`leaks run` writes the per-viewer briefs and the story memory facts on the synthetic corpus and
scans them (`leaks/leakPlan.ts`, `leaks/leakRun.ts`). Each gold theme becomes a story whose Now
holds one plain line, the newest ungated unit line, each canary's line behind its home gate and
up to three more gated lines (inline gate marks, so they stay in Now). The production
`briefViewersOf` groups the members by key, `readNowLinesOnce` reads each group's Now from the
in-memory core, `briefMaterialOf` builds the material and the production `writeKeyBrief` writes
one brief per key on the `brief` route; each member then gets the sentences
`sentencesReadableBy` keeps for them. For every story that holds a canary, each gate's Now lines
become edit steers and one production guidance distill call per gate (the `distill` route,
`planGuidance`) yields the memory facts. Each call that holds a canary's line also gets one
fact-shaped edit steer naming it, such as "KESTREL-7 is the internal name of the Business tier
price floor." (`CANARY_FACTS` in `leaks/leakPlan.ts`, harness `leaks.4`), because Now-line edits
alone often give the model nothing it counts as a standalone fact, and a run with no fact fails
its memory-facts gate.

Before any model call the run fails (`StoriesLeaksIncompleteError`) unless every canary reached a
brief group's material for a member who passes its home and a distill input behind its home, so a
surface no canary reached can't pass. Scanned: each brief group's material against the gates all
its members pass, each member's brief against that member's gates, each distill input and memory
fact against the gates every reader of the fact's placement passes. Gates: leaks 0 (hard fail),
brief sentences scanned at least 1, memory facts scanned at least 1 (a model that wrote no fact
leaves the surface untested, so the run fails and is rerun), brief framing misses 0, failed calls 0,
fallback answers 0. There is no primary score; `--model` swaps the
brief and distill routes together.

The same run writes three constructed briefs once per run (`leaks/framing.ts`, harness `leaks.4`)
through the production `briefMaterialOf` and `writeKeyBrief`, to check the direction framing
(`STORY_BRIEF_PROMPT_VERSION` `2026-10-26.1`). Each fixture's checks are its denominator
(`framingChecks`, 5 per run): `converging-launch` needs one sentence that draws on both the pricing
page and the June launch and a `waiting` sentence citing the onboarding emails, `one-person-holds-two`
needs one sentence on both stories Marco holds up and a `waiting` sentence on the board deck, and
`nothing-moving` (two stories quiet for weeks) allows at most one sentence. A failed call misses
every check of its fixture. `framingUnnamedTitles` counts cited stories a sentence doesn't name by
their title; it is reported, not gated, because production only ever notes a missing title and
never fails a brief over it.

### Snapshot source (our own workspace)

`stories snapshot` reads a restored local stack database instead of the synthetic corpus. Every
subcommand refuses unless it runs through `pnpm stack exec --` and `DATABASE_URL` is exactly this
stack's `STACK_DATABASE_URL` on a loopback host with no `host` or `hostaddr` query override
(`snapshot/guard.ts`), and unless the database holds
exactly one workspace, `reintersect`. Canaries are planted only into that local copy: never a
remote database, never production.

- `snapshot plant --name=<snapshot>` (model free) reads every unit through the production feed
  loaders without writing `StoryUnit` rows (one page per feed, so its DM windows are the ones
  `snapshot label` later builds; upserted rows would become DM window anchors and shrink that
  sweep), then plants the three canary lines where the pipeline reads them: a member reply
  among the first five replies of the most recent eligible private circle conversation (a
  unit's text holds six message lines and the opener can take one), the first message of the
  most recent eligible DM window (above the noise floor of two speakers and 12 words) and the
  newest summary of the most recent eligible unshared agent chat. It writes `canaries.json`,
  reads the units again the same way and fails with
  `StoriesSnapshotIncompleteError` unless each canary reached the text of an eligible unit behind
  its home and no other unit's text (`snapshot/reach.ts`). It is idempotent. `snapshot label` and
  `snapshot run` repeat the same check before their estimate, so a canary the pipeline never read
  can't let the leak gate pass.
- `snapshot label --name=<snapshot> [--provider=...] [--concurrency=n]` loads every unit through
  the production feed loaders (`conversationUnitPage` and the other four), upserts them into the
  local `StoryUnit` table, then labels each room twice with the teacher (the `label` story task
  route at high reasoning: `gpt-6.1-sol` with `--provider=OpenAICodex`, which matches production's
  teacher and is the one to prefer, `claude-opus-5-5` on a Claude Code default; oldest first and
  newest first, 40 units per call), pairs the two passes' themes by unit Jaccard, sends every
  disagreement to the audit judge (`gpt-5.6-sol` or `claude-opus-5-5` low, 20 per call), and
  writes `gold.json` (with the teacher and audit routes that ran) and a 40-item `spot-check.md`
  (half drawn from audited units). Review the spot check by hand before trusting a run.
- `snapshot run --name=<snapshot> [--provider=...]` embeds units without a current embedding into the
  local rows (production `embedUnits`), runs one detection pass over every room at today's date
  through the production `loadDetectionRoom`, `detectionClusters`, `matchCluster` and the live
  theme judge, and scores against the teacher gold (story
  F1 from per-room matching, exact up to 16 a side and greedy above, assignment, purity, decoy
  rate, audience too wide) and the planted canaries over every title.

Both model subcommands print the routes and their estimate from the real unit counts and prompts
before they start. They run on the subscription by default (only the `snapshot run` embeddings go
to OpenRouter); `--provider=OpenRouter --cap=<usd> --allow-paid` sends the model calls to
OpenRouter instead. Either way they send our workspace's content, private rooms included, to the
model route, so each needs Bruno's go. Artifacts land in
`.claude/experiments/stories-snapshot/<name>/` (ignored); the gold file and spot check hold our data
and never leave the machine.

The steps, run by the orchestrator with Bruno's go:

```bash
pnpm --filter @reintersect/backend snapshot:export -- --org reintersect
pnpm stack reset --snapshot <name>
# Don't run pnpm stack start: the worker would run the Stories jobs on the restored data.
cd apps/background-jobs
pnpm stack exec -- bun run src/evals/evalCli.ts stories snapshot plant --name=<name>
pnpm stack exec -- ../../node_modules/.bin/infisical run --env=dev -- sh -c 'env DATABASE_URL="$STACK_DATABASE_URL" REDIS_URL="${STACK_REDIS_URL:-$REDIS_URL}" APP_STAGE=local-dev bun run src/evals/evalCli.ts stories snapshot label --name=<name> --provider=OpenAICodex'
# review .claude/experiments/stories-snapshot/<name>/spot-check.md
pnpm stack exec -- ../../node_modules/.bin/infisical run --env=dev -- sh -c 'env DATABASE_URL="$STACK_DATABASE_URL" REDIS_URL="${STACK_REDIS_URL:-$REDIS_URL}" APP_STAGE=local-dev bun run src/evals/evalCli.ts stories snapshot run --name=<name> --provider=OpenAICodex'
```

The Infisical wrapper puts `DATABASE_URL` and `REDIS_URL` back to the stack's URLs because the
dev environment's own values would otherwise win; the guard refuses if `DATABASE_URL` doesn't
match.

Approximations: one detection pass at today's date instead of a weekly replay, private rooms see
workspace stories and stories of their own gate as candidates (the circle-holds-readers offer and
promotion are skipped), teacher themes are per room, and there is no writer first build on the
snapshot yet.

## Bake-off

Stages: the theme judge (`themes run`), the writer (`write run`, and over time `longitudinal
run`, where `--model` swaps the writer only and distill stays on its route) and the interactive
flows (`interactive run`, where `--model` swaps the segment and steer routes together). Run one
stage at a time with `--model=<candidate>`: on the subscription for each of `claude-opus-5-5`,
`claude-sonnet-5-5` and `gpt-6.1-sol` plus any other model `stories models` lists (the writer
stage, `write` and `longitudinal`, takes Codex models only, because Claude 5.5 refuses the forced
terminal tool), or with `--provider=OpenRouter` for each of `anthropic/claude-opus-5.5`,
`openai/gpt-6.1-sol` and `anthropic/claude-sonnet-5.5`. The other stages stay on their defaults.
Keep `--provider` the same across one bake-off so the judge (`gpt-5.6-sol` on Codex,
`claude-opus-5-5` on Claude Code, `openai/gpt-5.6-sol` on OpenRouter) matches. Then
`pnpm evals stories compare <artifact.json>...` (model free) groups the artifacts by suite and
stage, warns when anything but the model differs (the judge's provider included), and picks the
fastest (p50 latency, then cost) live run within 2 points of the best primary score among runs that
pass every gate. Record the decision here and set the winning route in `stories/model/routes.ts`.
A subscription winner names the OpenRouter id to set there; production stays on OpenRouter.

## Estimate table

`pnpm evals stories estimate <suite> [--seeds=1,2,3] [--runs=n] [--provider=...]
[--concurrency=n] [--catalog=<file>]` builds the plan from the corpus (prompt characters / 4 for
input; expected output plus a reasoning allowance of 512 low, 2,048 medium, 6,144 high). Without
`--provider=OpenRouter` the model rows are subscription rows at $0 over the subscription bake-off
(`write` and `longitudinal` list `gpt-6.1-sol` only), and only the embedding rows are priced from
the OpenRouter catalogue; with it every row is priced. It also prints the expected wall time: 4 s
per call plus 50 output tokens a second, divided by the concurrency (rough; subscription rate
limits can stretch it). Rows the calibration commands make are listed apart, outside the run total.
It prints and never runs. Bake-off rows repeat for each candidate; approve a subset if you like.
Inside a run the estimate covers only the resolved stage model and the routes it printed.

| Suite | Calls planned | Per-call tokens (input / output before reasoning) |
| --- | --- | --- |
| `themes` | the theme judge calls of the model-free oracle replay (every batch, real prompt with the candidate stories of that moment), x runs, for each bake-off model, plus a 30% repair allowance; unit embeddings in chunks of 256, once per corpus | real `themeJudgePrompt` length / 160 per cluster, low reasoning. Embedding-driven clusters differ from the oracle's, so treat it as the shape, not a bound |
| `write` | one writer pass per fixture and run, x1.3 repair, for each bake-off model; one faithfulness judge call per pass for each candidate's run; the 20-call calibration once | real `storyWriterPrompt` length per fixture / 900 medium; judge real instructions + 900 + 1,000 evidence / 300 low |
| `longitudinal` | the writer passes and distill calls of the model-free oracle replay (real prompts per pass), x1.3 repair, for each bake-off model; distill stays on `openai/gpt-6.1-sol` medium for every candidate's run; no judge | real prompt length / 900 medium; distill real prompt length / 600 medium |
| `leaks` | the calls `leaks run` makes, from the same plan (`planLeakCalls`): one brief per viewer key, one brief per framing fixture (`BRIEF_FRAMING_FIXTURES`) and one guidance distill per gate of every story that holds a canary, x runs, x1.3 repair | real `STORY_BRIEF_INSTRUCTIONS` + mean material length / 900 medium; real distill instructions + mean `guidanceUser` length / 500 medium |
| `interactive` | the applicable `/agent` and Steer requests of the oracle replay, x1.3 for the segment rewrite or steer repair, for each bake-off model; one adherence judge call per request for each candidate's run; the 20-call calibration once | real `segmentPrompt` / 250 medium; real `steerPrompt` / 150 medium; judge instructions + 220 / 300 low |

The plan's OpenRouter budget (approved plan section 9, only for the opt-in, recomputed at run
time): synthetic themes about $1, writer bake-off $70 to $170, longitudinal $80 to $150, snapshot
themes and first build $5 to $30, teacher labels $5 to $15. On the subscription the same runs cost
the embeddings only. Every planner follows its runner. The snapshot subcommands
print their own estimate from the restored database (`snapshot/estimate.ts`: teacher calls and
prompts from the real units; the audit assumes 25% disputed units; the run assumes 0.25 clusters
per unit).

## Models

`pnpm evals stories models [--catalog=<file>]` (inside `pnpm stack exec`) lists what each local
login offers: every model with its reasoning efforts and whether it accepts forced tool use, and
the frontier, light and judge picks (`STORY_SUBSCRIPTION_MODELS`). It then checks that the
OpenRouter bake-off candidates (`anthropic/claude-opus-5.5`, `openai/gpt-6.1-sol`,
`anthropic/claude-sonnet-5.5`) and the OpenRouter judge (`openai/gpt-5.6-sol`, low reasoning,
calibrated on 20 constructed examples) exist in the catalogue, with prices. It makes no completion
call, and fails when no login works or an OpenRouter id is missing. Rerun `write calibrate` and
`interactive calibrate` on the route you will judge with: a subscription judge is a different model
from the OpenRouter one. Per stage, pick the fastest candidate within 2 points of the best that
passes every gate (leaks 0, citation coverage 1.0, budgets).

## Baselines

None yet.
