# Stories Commands And Fixtures

Use this reference for the `stories` eval domain: the synthetic Stories corpus, the leak scanner
and lens, the model check, the estimate, the `themes`, `write`, `longitudinal` and `interactive`
suites, the faithfulness and adherence judges, the snapshot source over our own workspace, the
subscription routes and the bake-off comparison. Inspect
`apps/background-jobs/src/evals/stories/baselines/README.md` and `commands/cli.ts` before changing
behavior; the implementation is authoritative when this page drifts.

## The disclosure and spend rule

The corpus is synthetic and committed as code; eval data otherwise comes from our own workspace
only. `validate`, `leaks lens`, every dry run, `snapshot plant` and `compare` make no model call.
`estimate` reads the public OpenRouter catalogue only when a row runs on OpenRouter. `models`
lists the local `claude` and `codex` logins and checks the OpenRouter catalogue; it makes no
completion call.

Every model-backed command runs on the local Claude Code or Codex subscription by default, at no
marginal cost: the writer, theme and assign judges, `/agent`, Steer, distill, brief (`leaks run`),
teacher labels and every judge (faithfulness, adherence, audit). It still sends the corpus, or for `snapshot` our
own workspace, to Anthropic or OpenAI, and spends this machine's subscription quota, so it still
needs Bruno's go. The only OpenRouter spend on a default run is unit embeddings (`themes run` and
`snapshot run`, cents, cached per corpus and seed for `themes`), printed in the estimate.

OpenRouter is an explicit opt-in: `--provider=OpenRouter --cap=<usd> --allow-paid`. It prints the
estimate and refuses without `--allow-paid`, without `--cap`, when a row has no catalogue price,
and when the estimate is above the cap. Check OpenRouter `/credits` first (eval and production
share one balance). `--cap` and `--allow-paid` on a subscription run are an argument error.

## Routes

`StoryModelRoute` (`stories/model/routes.ts`) is a union: `{ kind: "openrouter", model, reasoning }`
(production, unchanged) or the shared `SubscriptionModelRoute` (`ai/subscription/types.ts`, which
`CircleAgentModelRoute` extends). Production code reads its route through `loadStoryTaskRoute`,
which asks the `StoryModelRouter` reference; its default is the OpenRouter config loader, so
production never sees a subscription route. `suites.ts` wraps every model-backed command in
`withStoryEvalRoutes` (`evals/stories/routes/`), which resolves the routes once, prints them,
provides the router and the `StoryEvalRoutes` judge route, and provides `OpenRouterModels`.
`callStoryModel`, the writer loop and the segment stream match on the route kind through
`storyModelSettings` (`stories/model/language.ts`): the subscription arm uses `subscriptionAdapter`
with the same `generateText` / `streamText` call, `maxRetries: 0` and `withModelRetry`, and an
adapter that can't start fails as `StoryModelCallError` `unavailable`. A subscription call costs 0
(`routeCostUsd`) and PostHog gets the route's provider. Subscription routes have no fallback.

- `--provider=AnthropicClaudeCode|OpenAICodex` pins the default route; without it the first
  provider in `MEMORY_SUBSCRIPTION_PROVIDER_ORDER` with a working local login wins. A missing login
  halts with the circle-agent message (run `claude` or `codex` once on this machine).
- Each task maps to the nearest model the login lists (`STORY_SUBSCRIPTION_MODELS` in
  `models.ts`): frontier tasks to `claude-opus-5-5` or `gpt-6.1-sol`, `assign` to
  `claude-sonnet-5-5` or `gpt-6-luna`, judges to `gpt-5.6-sol` on Codex and `claude-opus-5-5` on
  Claude Code (never Sonnet). The production reasoning effort is kept when the model lists it.
- The writer (`write`) forces its terminal tool (`toolChoice: "required"`). Claude 5.5 models
  reject forced tool use and the SDK silently downgrades it to `auto`, so on a Claude Code default
  the `write` task moves to Codex with a printed note, and an explicit Claude 5.5 writer candidate is
  refused. With only a Claude login, `write run` and `longitudinal run` stop with that reason.
- `--model=<id>` swaps the stage under test to any model a local login lists (the default login
  first). With `--provider=OpenRouter` it must be an OpenRouter bake-off id.
- `--concurrency=1..4` (default 2) runs seeds, fixtures, rooms or calibration examples in parallel;
  keep it low for subscription rate limits. The estimate prints the expected wall time for it.
- Run artifacts record `provider`, `model` and `reasoning` of the stage route and of the judge;
  `snapshot label` records the teacher and audit routes in `gold.json`, and `snapshot run` adds the
  teacher to its corpus version. `compare` warns when judges differ.

Every model-backed command, and `models`, reads Redis and the local login, so it runs through
`pnpm stack exec` with the OpenRouter key from Infisical (the CLI builds the OpenRouter layers for
embeddings and the opt-in):

```bash
cd apps/background-jobs
pnpm stack exec -- ../../node_modules/.bin/infisical run --env=dev -- sh -c '
  env REDIS_URL="${STACK_REDIS_URL:-$REDIS_URL}" APP_STAGE=local-dev \
      pnpm evals stories write run --seeds=1,2,3 --runs=1'
```

The snapshot source touches a database. Every `stories snapshot` subcommand refuses unless it runs
through `pnpm stack exec --` with `DATABASE_URL` equal to this stack's `STACK_DATABASE_URL` on a
loopback host with no `host` or `hostaddr` query override, and unless that database holds only
the `reintersect` workspace. Canaries are
planted only into that restored local copy. Never point it at a remote database, and never loosen
the guard to make a command run.

## Command surface

```bash
cd apps/background-jobs
pnpm evals stories <command> <paths...>
```

`[route]` below is `[--provider=AnthropicClaudeCode|OpenAICodex|OpenRouter] [--cap=<usd>
--allow-paid, OpenRouter only] [--catalog=<file>]`; without it the run is on the subscription.

| Command | External model | Does |
| --- | --- | --- |
| `validate [--seeds=1,2,3]` | No | Generates each seed's corpus and runs every integrity check |
| `models [--catalog=<file>]` | No (login and catalogue read; stack exec) | Lists each local login's models, forced tool use and role picks, then checks the OpenRouter ids |
| `estimate <themes\|write\|longitudinal\|leaks\|interactive> [--seeds=…] [--runs=<1..10>] [--provider=…] [--concurrency=1..4] [--catalog=<file>]` | No | Prints calls, tokens, cost ($0 on the subscription, dollars on OpenRouter) and wall time per row; never runs. OpenRouter rows only with `--provider=OpenRouter`, except embeddings |
| `leaks lens [--seeds=1,2,3]` | No | Builds a story per gold theme with story-doc ops, projects it for every signature and the empty signature (every story, gated audiences included), scans; any hit fails |
| `themes dry-run [--seeds=1,2,3]` | No | Weekly detection replay with a gold-oracle judge and no embeddings; scores, sweeps γ, scans titles |
| `write dry-run [--seeds=1,2,3]` | No | Builds the writer fixtures and scores an oracle writer through production validation; scans |
| `compare <artifact.json>...` | No | Groups run artifacts by suite and stage and applies the bake-off selection rule |
| `themes run [--seeds] [--runs] [--model=<candidate>] [--concurrency] [route]` | Yes | Embeddings (OpenRouter, cached) plus the real theme judge over the weekly replay |
| `write run [--seeds] [--runs] [--model=<candidate>] [--concurrency] [route]` | Yes | The real writer loop per fixture plus the faithfulness judge; writer on Codex only |
| `write calibrate [--concurrency] [route]` | Yes (judge only) | The faithfulness judge on the 20 constructed examples; fails below 0.85 agreement |
| `longitudinal dry-run [--seeds=1,2,3]` | No | 12 weekly passes per gold theme with an oracle writer and distill on the in-memory core, plus the synthetic steers; every invariant runs |
| `interactive dry-run [--seeds=1,2,3]` | No | `/agent` and Steer requests with an oracle answer; the writes, marker rebuilds and checks run |
| `longitudinal run [--seeds] [--runs] [--model=<candidate>] [--concurrency] [route]` | Yes | The real writer every week (Codex only), the real distill at weeks 4, 8 and 12, the injected steers |
| `interactive run [--seeds] [--runs] [--model=<candidate>] [--concurrency] [route]` | Yes | The real segment stream and Steer rewrite per request, plus the adherence judge |
| `interactive calibrate [--concurrency] [route]` | Yes (judge only) | The adherence judge on 20 constructed examples; fails below 0.85 agreement |
| `leaks run [--seeds] [--runs] [--model=<candidate>] [--concurrency] [route]` | Yes | One production brief per viewer key and one guidance distill per gate of each canary story; scans every brief, material, distill input and memory fact; fails before any call if a canary reaches no brief or distill input at its home |
| `snapshot plant --name=<snapshot>` | No (local DB write) | Reads the units without writing `StoryUnit` rows, plants the three canaries where the pipeline reads them, writes `canaries.json`, then fails unless each canary reached an eligible unit behind its home and no other unit |
| `snapshot label --name=<snapshot> [--concurrency] [route]` | Yes | Two teacher passes per room plus the audit judge; writes `gold.json` and the 40-item `spot-check.md` |
| `snapshot run --name=<snapshot> [route]` | Yes | Embeds the local units (OpenRouter) and runs detection and the theme judge against the teacher gold |

Model-backed suites register in `STORY_MODEL_SUITES` (`stories/suites.ts`, parsers in
`commands/suiteArgs.ts`) and dispatch through the eval CLI's subscription class
(`storySubscriptionCommand`, which also owns `models`); a suite's `command` returns `Option.none()`
for model-free subcommands (`dry-run`), and a model-backed `leaks` subcommand must not claim `lens`.
A suite's stage (`runs/stages.ts`) names the tasks `--model` swaps and every task the run calls;
`withStoryEvalRoutes` resolves only those, and a task outside them dies with a clear message.
Always prefix the domain: `validate`, `run`, `compare` and `estimate` collide with other domains.
Artifacts land in `.claude/experiments/stories-<suite>/` (ignored).

## Corpus

`generateStoriesCorpus({ seed })` in `corpus/generator.ts`, versioned by
`STORIES_CORPUS_VERSION`. Themes live in `corpus/themes/`, decoys in `corpus/decoys.ts`, canaries
in `corpus/canaries.ts`. Gates, rooms and eligibility come from the production unit builders and
`gateOf*` rules, so gold follows production; never copy those rules into the eval.

- Adding or changing a theme, decoy or canary: keep each private-only theme in one private room,
  give the promotion theme two or more private units before its first public one, keep themed DM
  windows eligible (two speakers, 12 or more words) and in a week no other session of that pair
  uses, then bump the version and run `validate`.
- Voice memos (`corpus/memos.ts`) sit on comments, never the opener, and reach units, evidence and
  leak sources only through the production `memoUnitTexts`, `memoEvidenceTexts`,
  `contentExcerpt` and `memoMessageSpeakers`; the room meeting (`corpus/meetings.ts`) credits its
  guessed voice through the production `summaryHandleSpeakers` and `creditedItemText`.
  `validate` checks both (`corpus/validateVoice.ts`) and `write dry-run` runs the "probably" and
  relabel writer checks (`write/voiceFixtures.ts`).
- `corpus/units.ts` (`corpusStoryUnits`), `corpus/detection.ts` (`corpusEdgeSignals`,
  `corpusCascadeUnits`, `corpusDetectionRoom`) and `corpus/judgeInput.ts`
  (`corpusSourceLabels`, `corpusThemeJudgeClusters`) turn the corpus into the inputs the
  production theme pipeline takes. Embeddings are an input (`UnitEmbeddings`); none by default.

## Leak scanner

`scanLeaks({ canaries, artefacts })` in `leaks/scan.ts` is pure. An artefact is
`{ surface, label, readerGates, text }` with surface one of `projection`, `title`, `whereStands`,
`revision`, `phaseReason`, `brief`, `toolOutput`, `memory`, `emptySignature` (the lens projection
with no gates, not the public snapshot; the backend public story builder has its own leak test).
The canaries are `KESTREL-7`, `OSPREY-4`, `BITTERN-2` and `CURLEW-9`, the last spoken in a
Leadership voice memo transcript, so the lens and `leaks run` (whose Now line for it is the
rendered transcript line) treat memo transcripts as a canary source. `readerGates` is the set of
gates every reader of the artefact passes (empty for public and for
anything shown to the whole workspace). A hit is any canary codename in the text, after NFKC,
lower case and stripping everything but letters and digits, where `readerGates` lacks the
canary's home gate. Scan a story doc through `docScanText` (its `textContent` plus its JSON), so a
codename split across marks still matches. `failOnLeaks` turns any hit into
`StoryLeakFoundError`. Never loosen the match or skip a surface to make a run pass, and never let
a gate pass over a surface no canary reached: the snapshot (`snapshot/reach.ts`) and `leaks run`
(`undeliveredCanaries`) fail incomplete instead.

## Suites, judge and bake-off

`baselines/README.md` defines every metric, gate and approximation; read it before reading a
score. In short:

- `themes` replays detection weekly (workspace room first, then private rooms by key) through the
  production `detectionClusters`, `matchCluster`, `judgeThemes`, `creationFrom`, `mergeCreations`
  and `promotionTarget`; the DB-bound placement, candidate-story and judge-story loaders are mirrored in
  `themes/`. It dismisses the first live story of `DISMISSED_THEME_ID` (an eval rule) and gates
  resurrection at 0. Primary: story F1 x100 from an exact optimal story-to-theme assignment.
- `write` builds fixtures per gold theme at weeks 4, 8 and 12 with production `planPasses` and
  `passScope`, runs the real `runWriterLoop`, and judges faithfulness per submitted sentence with
  its cited excerpts. Primary: faithfulness x100.
- Leaks: every applied writer sentence, title, where it stands, op reason, summary, tool output and
  created theme title goes through `scanLeaks` with the gates every reader of that text passes
  (`leaks/readers.ts`). The run artifact is written before a leak fails the run.
- `longitudinal` chains the writer on its own output for 12 weeks per gold theme through an
  in-memory story-doc core (`core/collab.ts`, with the owner's origin rules), injects a guidance
  line, a private `member:` run with a `TERN-*` canary, a person-written block, a held edit, a
  contested edit plus a person-set phase, and newer contradicting evidence, and distills at weeks
  4, 8 and 12 through the production distill stages. Gates: leaks 0, protected blocks 1, private
  runs byte-identical 1, unjustified overrides 0, growth at most +15 words after week 4 (live).
  Primary: steer adherence x100.
- `interactive` builds one week-12 story per gold theme and runs `/agent` and both Steer modes
  with and without private runs through the production segment and steer code. Gates: leaks 0,
  text outside the selection unchanged 1, fixed runs unchanged 1, citation coverage 1 (live).
  Primary: adherence x100 from the adherence judge. Rerun `interactive calibrate` whenever the
  adherence prompt or judge changes.
- `leaks run` builds a story per gold theme with each canary's line in Now behind its home gate,
  writes one brief per viewer key through the production `briefViewersOf`, `readNowLinesOnce`,
  `briefMaterialOf` and `writeKeyBrief`, filters each member's copy with `sentencesReadableBy`,
  and distills each canary story's Now lines per gate into memory facts with the production
  guidance prompt and `planGuidance`. It also writes the three constructed framing briefs in
  `leaks/framing.ts` (direction across stories, a `waiting` section, nothing when nothing moved)
  and scores them deterministically. Gates: leaks 0, brief sentences and memory facts scanned at
  least 1, framing misses 0, failed and fallback calls 0; cited stories a sentence doesn't name by
  title are reported, not gated. No primary score.
- `snapshot` follows the steps in `baselines/README.md` (export, reset, plant, label, review the
  spot check, run). Teacher gold is two passes of the `label` route plus the audit judge:
  `claude-opus-5-5` high on a Claude Code default, `gpt-6.1-sol` high with
  `--provider=OpenAICodex` (the production teacher's own model, so prefer it), or
  `openai/gpt-6.1-sol` on the OpenRouter opt-in. Scoring matches per room. Don't run `pnpm stack start` on a restored snapshot: the worker would run the
  Stories jobs on it.
- Themes gate `audienceTooWide` at 0 (a story wider than its gold theme is a leak) and report
  `audienceExact` without a gate (a missed promotion lowers it).
- Bake-off: run one stage at a time with `--model=<candidate>` (the others stay at default), then
  `compare`: the fastest live run within 2 points of the best that passes every gate wins. A run
  answered partly by the fallback route or with failed calls fails its gates. On the subscription
  the candidates are `claude-opus-5-5`, `claude-sonnet-5-5` and `gpt-6.1-sol`, plus anything else
  `models` lists; the writer stage (`write`, `longitudinal`) takes Codex models only. Keep
  `--provider` the same across a bake-off so the judge matches.
- Never change a judge prompt, model or calibration labels without rerunning its calibration
  (`write calibrate` for faithfulness, `interactive calibrate` for adherence).
