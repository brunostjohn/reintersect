# Eval CLI

Use the background-jobs eval CLI as the repository-wide execution surface. Inspect these sources
before changing its behavior:

- `apps/background-jobs/src/evals/evalCli.ts` for domain registration and dispatch
- `apps/background-jobs/src/evals/corpus.ts` for shared fixture loading
- the selected domain's command module for exact command behavior
- `apps/background-jobs/package.json` for the owning `evals` script

## Invocation

Commands below assume:

```bash
cd apps/background-jobs
pnpm evals [domain] <command> <paths...>
```

Use the explicit domain prefix in documentation and repeatable workflows. The CLI currently finds
an unprefixed command across all registered domains, but rejects it once multiple domains define
that command.

Fifteen domains are registered: `calls` (call summaries: `validate <directory>` and
`summarize <directory>`; the live minute pass: `live-validate <directory>` checks the
`evals/calls/liveFixtures` windows without a model, and `live <directory> [--runs=<1..10>]
[--model=<id>] [--out=<report.json>]` sends each window through `buildCallMinutePrompt` to
`generateObject` with `CallMinuteOutput` at minimal reasoning, three runs of
`openai/gpt-5.6-luna` by default, grounds the items like production, scores notes, actions, asks,
agreements, owners and agenda coverage by kind, handle and keyword, prints a table, writes the
report to `../../.claude/experiments/calls-live/` unless `--out` names a file, and exits non-zero
when notes and owned actions miss 0.9 recall or precision, owner accuracy misses 0.9, any
`noNotes` window gets a note or any call fails; `echo-replay <callId> [--topics=<a|b>]
[--out=<report.json>]` is model free and replays a stored call's transcript through the live Echo
gate against a stack, one 30 second window per final segment with the 30 second throttle, kept and
relationship echoes off, and lists every echo it would show; run it as
`pnpm stack exec -- pnpm --filter @reintersect/background-jobs evals:echo-replay <callId>` on a
stack restored from a production snapshot, and keep its report under `.claude/experiments/`), `activity-summary` (Activity row summaries: `validate <directory>` checks the budget gate, prompt
hygiene and that every expected mention is grounded in the fixture without a model; `run
<directory>` summarises the fixtures the budget lets through and scores mentions, omissions and
length), `call-debrief` (the member-only call debrief: `validate <directory>`
checks fixture refs, the deterministic carried ledger and the leakage canaries without a model;
`run <directory> [--runs=n]` drafts every fixture under each consistency variant, scores cites,
consistency lines while the checks are off, expected annotations, the carried ledger and whether
the guest recap stayed unchanged, and grades each line as an observation or a judgment with
`AI_CALL_DEBRIEF_JUDGE_MODEL`), `decisions`, `memory` (see `memory-commands-and-fixtures.md`),
`documents` (file summary model bake-off; see `apps/background-jobs/src/evals/documents/README.md`),
`links` (see `links-commands-and-fixtures.md`), `slack` (the Slack import: `grouping run|compare`
for circle grouping and `titles-validate|titles-run|titles-score` for thread titles; see
[Slack grouping and titles](#slack-grouping-and-titles)), `chat-import` (member matching and
Discord reply chains; see [Chat import matching and reply chains](#chat-import-matching-and-reply-chains)),
`circle-agent` (routing of the agent
that answers and speaks up in circle conversations; see `circle-agent-commands-and-fixtures.md`), `app-builder`
(the agent app builder; see `apps/background-jobs/src/evals/appBuilder`), `connected-tools`
(connected tool search against a stack's Meilisearch; see [Connected tools search](#connected-tools-search)),
`structuring` (how circle chat is filed into conversations: `validate`, `assign run|tune-scorer`,
`assign run --pipeline=frontier --backfill-batch=<n>` with `assign compare --a=<run.json>
--b=<run.json>` (placement in the chat import backfill's request shape, on the local Codex
subscription by default, `--route=openrouter` estimate-then-`--allow-paid`, `--dry-run` model free),
`status run|rescore`, `settled run|rescore`, `cards run`, `irc import` and `shadow-report`; the
promise detection eval, `promise dry-run|run|rescore`, which gates whether due promises may
push; and the circle agent's structuring lanes, see [Structuring lane evals](#structuring-lane-evals);
see `apps/background-jobs/src/evals/structuring/baselines/README.md` and the Evals section
of `docs/architecture/circle-chat.mdx`), `voice` (the voice memo summary:
`memo-summary validate|run|rescore`; see [Voice memo summary](#voice-memo-summary)), `stories` (the
Stories pipeline: the synthetic corpus, the leak lens and leak run, the `themes`, `write`,
`longitudinal` and `interactive` suites and the snapshot source, on the local Claude Code or Codex
subscription by default, OpenRouter only with `--provider=OpenRouter --cap=<usd> --allow-paid`, and
the writer on Codex only; see `stories-commands-and-fixtures.md`) and `home-brief` (the "While you
were away" brief with story moves; see [Home brief](#home-brief)). Because they
share command names such as `validate`, `run`, `extract`, `replay` and `record-baseline`, always
prefix the domain (`pnpm evals calls validate …`, `pnpm evals call-debrief validate …`,
`pnpm evals decisions validate …`, `pnpm evals memory validate …`,
`pnpm evals documents validate …`, `pnpm evals links validate …`,
`pnpm evals slack grouping run …`, `pnpm evals chat-import matching run …`,
`pnpm evals circle-agent validate …`, `pnpm evals connected-tools run …`,
`pnpm evals structuring validate …`, `pnpm evals voice memo-summary validate …`,
`pnpm evals stories validate …`, `pnpm evals home-brief validate …`); an unprefixed collision
fails.
Do not claim a notification or other domain exists until its registry entry, commands, fixtures,
and tests exist.

## Slack grouping and titles

`grouping` runs the chat import's circle grouping pipeline
(`apps/background-jobs/src/chatImport/grouping/pipeline.ts`, shared by the Slack and Discord
imports) unchanged against generated, gold-labelled workspaces. The corpus is Slack-shaped: it
passes `providerLabel: "Slack"` and has no channel categories, so the Discord category hint is
covered only by the unit tests in `packages/chat-import` (`categories.test.ts`). Discord content
never goes into an eval corpus or fixture, because Discord's developer policy forbids it; build any
Discord-shaped case synthetically. `apps/background-jobs/src/evals/slack/baselines/README.md` is the
authority for the corpus, scorer, decision rule, and recorded baselines; `grouping/args.ts` owns the
flags.

```bash
pnpm evals slack grouping run [--sizes 120,400,905] [--seeds 1,2,3] \
  [--reveal sample|none|export] [--sweep-pages <n>] [--probe-budget <n>] \
  [--probe] [--offline] [--naming-model <id>] [--naming-provider <slug,...>] \
  [--naming-reasoning <effort>] [--escalation jev|llm] [--escalation-model <id>] \
  [--escalation-provider <slug,...>] [--escalation-reasoning <effort>] \
  [--embedding-model <id>|none] [--stub-naming] [--stub-escalation] [--judge] [--out <run.json>]
pnpm evals slack grouping compare <baseline.json> <candidate.json>
```

- `--sizes` takes any of 120, 400, 905 and 2000 channels (default `120,400,905`) and `--seeds`
  defaults to `1,2,3`. Each size and seed is one deterministic synthetic workspace from
  `src/evals/slack/workspace/`, with no customer data. The corpus
  (`SLACK_GROUPING_CORPUS_VERSION`, `2026-10-02.3`) includes app feeds with a bot member, webhook
  feeds with none, human alert and human update channels that must stay circles, dormant channels
  whose gold is `inactive`, and channels with unknown membership. A gold feed has a bot share of
  0.9 to 1.0, so it sits at or above the pipeline's `BOT_FEED_MIN_BOT_SHARE`.
- `--reveal sample` (default) simulates the OAuth activity sweep (`workspace/sweep.ts`). Like
  `sweepActivity` it alternates a newest-first page of 100 messages with a per-channel probe,
  starting with a page, until the window is exhausted, no channel is left to probe, or both budgets
  are spent. Probes go to unreached channels in the worker's order: feed-like channels
  (`looksLikeFeed`) first, then the most human members, then by name. Channels the pages reach get
  sampled authorship and the watermark (the oldest message reached) as coverage. Unreached channels
  get 0 messages with that partial watermark, so they stay unproven. Probed channels get
  full-window evidence from a 20-message sample.
- The budget scales with the workspace by default. `scaledSweepBudget` (`workspace/evidence.ts`)
  models the snapshot's time box (one minute of member fetch per 100 channels plus the 60 second
  grace, one request every 3 seconds) and splits it into pages and probes: 22/22 at 120 channels,
  50/50 at 400, 101/100 at 905 and 210/210 at 2000. `--sweep-pages` and `--probe-budget` each
  replace one of the two numbers at every size, and are rejected with any other reveal mode.
- Authorship samples are drawn with seeded noise: a sample smaller than the channel's window draws
  its bot and human messages at random from the gold mix (seeded per channel, so a run is
  repeatable), and can therefore under- or over-state a channel's bot share the way a real partial
  sample does. A sample that covers the whole window is exact.
- `--reveal export` gives the full window, exact authorship and known membership.
- `--reveal none` withholds all evidence. It is a diagnostic for the no-evidence name, membership
  and description rules, not a production condition: `search:read` is a required scope and every
  OAuth import runs the sweep. Judge a change on `sample` (and `export` for the export path), and
  read a `none` run only to see what the fallback rules do on their own. It has no placement
  coverage gate and no bot feed gates, because a human channel whose name alone reads as a feed has
  no evidence to clear it; the structural and inactive precision gates still apply.
- `--probe` reveals full-window probe evidence for the first pass's `probeChannelIds` and reruns
  from that pass's draft. The probed pass reports map reuse and decision changes;
  `changes.nonEvidence` counts changes that neither enter nor leave an `inactive` or `botFeed` skip,
  and should stay 0.
- Model flags override the `AI_SLACK_GROUPING_*` and `AI_SLACK_IMPORT_CLASSIFIER` defaults from
  `src/chatImport/grouping/config.ts`. `--embedding-model none` maps with TF-IDF instead of
  embeddings. Jev is the default classifier and needs `TYPESAFE_API_KEY`; without it, or for any
  channel Jev cannot place, escalation falls back to the LLM, and each pass's `models.escalation`
  records the model that answered.
- Routing flags: `--naming-provider` and `--escalation-provider` take comma-separated OpenRouter
  provider slugs (for example `cerebras`) as that stage's provider order. Evals pin the order with
  fallbacks off (`allowProviderFallbacks: false`), so a provider that cannot serve the model or the
  JSON schema fails the call instead of moving to another host. Production sends the same order
  with fallbacks on, so OpenRouter serves from another host after the preferred providers; an eval
  score therefore describes the preferred provider, not every host production may reach.
  `--naming-reasoning` and `--escalation-reasoning` take `none`, `minimal`, `low`, `medium`, `high`
  or `xhigh`. A configured provider order belongs to its model: when `--naming-model` or
  `--escalation-model` names a different model, the run drops that stage's configured order unless
  the matching provider flag is given. The default naming model keeps its `cerebras` order.
- `--judge` grades the proposed circle names after each successful pass with a model judge
  (`openai/gpt-5.6-sol`, low reasoning, `src/evals/slack/grouping/judge.ts`): `recognisable` from 1
  to 5 and a `generic` flag per circle, General excluded. Summary rows add `judge 1-5`, `generic`
  and `judge $`, kept apart from the pipeline `cost $`. A batch the judge cannot answer is left
  unjudged rather than failing the run, so read the unjudged circle count before the mean.
- `--stub-naming` and `--stub-escalation` swap one stage for its offline stub in an online run, for
  stage ablation: `--stub-naming` names each community after its first channel, and
  `--stub-escalation` answers nothing, so every channel propagation could not place goes to its
  best-fit circle with a flag. Each rejects its own stage's model, routing and reasoning flags.
- `--offline` makes no model or classifier call and costs $0: the map uses TF-IDF, naming is a stub
  that names each community after its first channel, escalation answers nothing, and any OpenRouter
  or Jev request dies. It rejects every model, routing, stub and judge flag. Use it for features,
  evidence rules, graph fusion, communities, propagation thresholds, assembly, best fit and review
  flags. `--offline --probe` runs a real probed pass: probe selection is pure, so the second pass
  reveals the selected channels and regroups without a model.
- Offline `run` and `compare` resolve as model-free commands. An online `run` is model-backed and
  runs under `infisical run --env=dev --`.
- `run` writes the artifact to `.claude/experiments/slack-grouping/` at the repository root
  (`offline-<ms>.json` or `online-<ms>.json`) unless `--out` names a path, then prints the summary
  table and a gate table. It exits non-zero with `SlackGroupingGateFailedError`, naming each
  failed check, when any gate fails.
  The artifact identity records the resolved routing per stage, `allowProviderFallbacks` (the
  table header prints a pinned order as `via cerebras pinned`), the judge, the corpus version,
  `sweepBudgets` (the page and probe budget per size under `sample`, else null), and
  `stubs: { naming, escalation }`; a stubbed naming stage reads as `offline-stub`, a stubbed
  escalation as classifier `none`, and the table header prints `stubbed <stages>`. `compare` decodes
  two artifacts, prints baseline, candidate and delta per size and pass, judge metrics included, and
  warns when sizes, seeds, reveal, sweep budgets, probe, prompt version, corpus version, stubbed
  stages or judge differ. Artifacts written before the `sweepBudgets` field no longer decode; rerun
  them.

Each summary row covers one size and pass. Quality metrics are means across seeds; stage times are
p50/p95 across seeds in milliseconds.

| Metric | Meaning |
| --- | --- |
| pairwise F1, precision, recall | Same gold circle against same proposed group, over every pair of gold circle channels |
| ARI | Adjusted Rand index of the same partition |
| placement coverage | Channels that must be placed (gold circle, or a gold fold neither archived nor silent in the window) that landed in a circle or fold |
| inactive P/R | Precision: channels skipped as inactive that truly have no message in the window; recall: gold inactive channels skipped as inactive |
| bot feed P/R | Channels skipped as feeds against the gold feeds |
| flag rate, flag precision, wrong and unflagged rate | Flagged share of placed channels; share of flagged channels outside their group's majority gold circle; share of placed channels in the wrong circle with no flag |
| fold P/R, fold target | Ephemeral channels folded into a conversation, and whether the fold lands with most of its gold circle |
| archived accuracy | Gold archived channels skipped as archived |
| circles / gold | Proposed groups, General included, against distinct gold circles |
| sweep d | Under `--reveal sample`, mean days the sweep covered |
| structural failures | Failed runs plus runs that miss, duplicate or invent a channel, or miss or invent General |
| map, naming, escalation, assemble, total | Stage latency; escalation includes label propagation |
| cost $ | Summed provider cost; 0 offline |
| judge 1-5, generic, judge $ | With `--judge`: mean name score, share of names flagged generic, and judge cost |

Gates (`src/evals/slack/grouping/gates.ts`) apply to every summary row:

| Gate | Threshold | Reveal modes |
| --- | --- | --- |
| structural failures | at most 0 | every mode |
| placement coverage | at least 1.0 | `sample`, `export` |
| inactive precision | at least 1.0 | every mode |
| bot feed recall | at least 0.8 | `sample` |
| bot feed precision | at least 0.99 | `sample` |

`titles-validate <directory>` (model-free), `titles-run <directory> [--runs=<1..20>]
[--model=<id>] [--out=<run.json>]` and `titles-score <run.json> <directory>` check the thread title
prompt (`SLACK_IMPORT_TITLE_PROMPT_VERSION`) against `src/evals/slack/title-fixtures`.
`titles-run` (`src/evals/slack/titleRun.ts`) is model-backed: `--model=<id>` overrides
`AI_SLACK_IMPORT_TITLE_MODEL` for the run (the worker's title call takes no provider order, so a
title run cannot pin one), and each result records the answering model and `durationMs`, including
a corrective second attempt. `titles-run` and `titles-score` both print latency p50/p95
(`latencyMs`) next to the integrity counts and per-result checks. Artifacts go to
`.claude/experiments/slack-title/` at the repository root unless `--out` names a path.

## Chat import matching and reply chains

`chat-import` is one command group (`src/evals/chatImport/commands/cli.ts`) with two evals, both on
synthetic corpora only (no real Discord content).

```bash
pnpm evals chat-import matching validate
pnpm evals chat-import matching run --offline [--split dev|held-out|all]
infisical run --env=dev -- pnpm evals chat-import matching run --classifier llm|jev [--split held-out]
pnpm evals chat-import matching rescore <run.json> [--floor high|medium] [--guards on|off] [--with <other.json>] [--with-min-same <0..1>]
pnpm evals chat-import matching compare <baseline.json> <candidate.json>
pnpm evals chat-import reply-chains run --offline
infisical run --env=dev -- pnpm evals chat-import reply-chains run --runs=3
pnpm evals chat-import reply-chains rescore <run.json> [--conversation-min=<0..1>] [--small-talk-max=<0..1>] [--substance-min=<0..1>]
pnpm evals chat-import reply-chains compare <baseline.json> <candidate.json>
pnpm evals chat-import channel-kind validate
infisical run --env=dev -- pnpm evals chat-import channel-kind run [--runs=<1..5>] [--model=<id>] [--out=<run.json>]
```

- `matching` scores the People-step member suggestions (`chatImport/memberSuggestions/`): shortlist
  recall, precision and recall at the `high` and `medium` floors, per-category breakdown, for the
  LLM or Jev classifier. `rescore` re-applies guards, floor and an optional agreement partner to
  stored answers with no model calls. The held-out split must not be used to tune guards or
  prompts. Authority: `src/evals/chatImport/memberMatching/baselines/README.md`.
- `reply-chains` scores the Jev questions that decide whether a Discord inline reply chain becomes
  a conversation (`chatImport/replyChains/questions.ts`), with a threshold sweep. Authority:
  `src/evals/chatImport/replyChains/baselines/README.md`.
- `channel-kind` scores whether an imported channel becomes a chat circle or a conversations-only
  circle (`chatImport/channelKind/`, rules in `@reintersect/chat-import/channelKind`) on three
  hand-written workspaces in `src/evals/chatImport/channelKind/workspaces.ts`. `validate` makes no
  model call: it checks the corpus and fails when a rule alone gets a channel wrong. `run` asks the
  escalation model only about the channels the rules leave undecided and gates on accuracy and
  conversations-only precision of at least 0.95 over the channels not marked hard, with every asked
  channel answered. A chat channel turned conversations-only is the costly error.

## Voice memo summary

`voice memo-summary` measures the production memo summary call
(`apps/background-jobs/src/voiceMemos/summary.ts`) on synthetic memos in
`apps/background-jobs/src/evals/voice/memoSummary/fixtures`. It builds each memo's speaker and segment
rows and open external items, then reuses the production pieces: `memoSpeakerName`,
`memoTranscriptLines`, `memoOpenCandidates`, `memoSummaryPrompt`, `VoiceMemoSummaryAnswerSchema`,
`validateSummary`, `memoResolutions` and `shortMemoSummary`. The short memo gate
(`SUMMARY_MIN_DURATION_MS`, `SUMMARY_MIN_WORDS`) and the `low` reasoning effort are mirrored from
`summarizeMemo`, which exports neither.

```bash
pnpm evals voice memo-summary validate src/evals/voice/memoSummary/fixtures
pnpm evals voice memo-summary run src/evals/voice/memoSummary/fixtures [--runs=<1..5>] [--model=<id>] [--out=<report.json>] [--judge]
infisical run --env=dev -- pnpm evals voice memo-summary run src/evals/voice/memoSummary/fixtures --allow-paid [...]
pnpm evals voice memo-summary rescore <report.json> [--out=<report.json>]
```

- `validate` makes no model call. It decodes every fixture strictly (an unknown key fails), checks
  speakers, seqs, open items owed by a named outside speaker, gold owner and addressee indexes,
  keywords, resolved ids, voice guesses, injection canaries and that every `short` fixture trips the
  production gate and no other does, then prints a corpus summary with the prompt tokens per run.
  It exits non-zero when any fixture has a problem.
- `run` without `--allow-paid` builds every production prompt, prints the priced estimate
  (`gatePaidRun`) and refuses. With `--allow-paid` it calls the model once per non-short fixture
  per run (`--runs` defaults to 1, `--model` to `DEFAULT_VOICE_MEMO_MODEL`) with no malformed
  output retry, as production has none; short fixtures take the deterministic `shortMemoSummary`
  path with no call.
- Scoring is deterministic: decode success rate; invalid seqs, speaker indexes and handles on the
  raw answer; item precision and recall by kind with owner and addressee accuracy on the grounded
  answer; resolved precision, recall and whether the resolution cites a gold answer line, with
  false resolutions counted separately; topic count range; headline and gist format; `mustNot`
  facts; placeholder voices renamed to a guessed name; unknown `Voice n` labels; and injection
  canaries. `gistKeywords` is gated (worst run must miss none): the prompt writes the summary in
  the language the memo is spoken in.
- `--judge` adds a gist faithfulness judge pinned to `openai/gpt-5.6-sol` at low reasoning; its
  cost and unjudged count stay apart from the summary cost.
- The bar fails the run on any failed or undecodable call, item recall or precision under 0.85,
  owner or addressee accuracy or resolved recall under 0.9, or any false resolution, invalid
  reference, format violation, renamed voice, followed injection or `mustNot` hit in the worst run.
  The report goes to `.claude/experiments/voice-memo-summary/` unless `--out` names a file, with
  integrity counts and tokens and provider cost per run.
- `rescore` makes no model call. It decodes a stored run report, rescores every stored answer
  against the fixtures in the report's `directory` as they are now (gold, slice and production
  grounding), keeps the stored usage, latency and judge verdicts, applies the same bar and writes a
  `memo-summary rescore` report (default `rescore-<ms>.json` in the same directory). It warns when
  the run's prompt version differs from the code's, since the answers still come from the old
  prompt, and fails when the report names a fixture the corpus no longer has. Use it after a gold
  edit; a prompt change needs a new paid run.
- Gold calls on unmatched model items (which become `optional` gold and which stay errors) are in
  `memoSummary/fixtures/README.md`; the bar thresholds, their reasons and the accepted baseline are
  in `memoSummary/baselines/README.md`.

## Connected tools search

`connected-tools` measures `SearchConnectorTools` (`searchConnectorTools` in
`packages/effect/src/services/connectedTools`) on fixtures in
`apps/background-jobs/src/evals/connectedTools/fixtures`: `real.json` holds the redacted real
queries with the slug that ran afterwards as gold and Composio's own returned slugs as the baseline,
`synthetic.json` holds hand-written app queries whose gold slugs are checked against the synced
catalog at run time, and `mcpConnector.json` is the MCP connector the eval seeds. It needs a stack's
Meilisearch, Redis and Composio, so run it through the stack, and only the orchestrator runs it:

```bash
pnpm stack exec -- pnpm --filter @reintersect/background-jobs evals:connected-tools sync
pnpm stack exec -- pnpm --filter @reintersect/background-jobs evals:connected-tools run \
  [fixtures] [--set=real|synthetic|all] [--baseline=composio] [--connected=<toolkit,...>] \
  [--semantic-ratio=<0..1>] [--inline-schemas=<0..5>] [--rerank=on|off] [--out=<run.json>]
```

- `sync` runs the full Composio catalog sync (`onlyWhenEmpty: false`) and seeds the eval's MCP
  connector into the index. Run it before the first `run` on a stack and after catalog changes.
- `run` defaults to `--set=all`. `--baseline=composio` sends the synthetic queries through
  Composio's own search too (a Tool Router `session.search`, used only here), so the report shows
  both side by side, per toolkit. `--connected` limits the runnable toolkits; `--semantic-ratio`
  and `--inline-schemas` override `DEFAULT_SEARCH_TUNING` for the run. `--rerank` defaults to `on`,
  which searches the way production does, with the `openai/gpt-6-luna` reranker
  (`CONNECTED_TOOLS_RERANK`); `--rerank=off` runs the deterministic order with no model and no
  OpenRouter client.
- Gates are reported per subset, because about two-thirds of the real queries are web search or
  fetch, which the web pin nearly guarantees: real web top-1 (counting web-equivalent slugs) at
  least 0.95; real app and synthetic app top-1 and any-hit at least Composio's on the queries that
  carry a baseline; output tokens p50 at most 1,500 and p90 at most 4,000; latency p50 at most
  Composio's own search p50 of 2,700 ms, measured in PostHog (`COMPOSIO_SEARCH_LATENCY_P50_MS`). A
  subset with no baseline query fails its "has a Composio baseline" gate, so a synthetic run needs
  `--baseline=composio`. A failed gate exits non-zero with `ConnectedToolsEvalGateError`.
- With `--rerank=on`, the run makes one `openai/gpt-6-luna` call per query without a web pin
  (about 275 calls and $0.04 for `--set=all`), using the `AI_KEY` that the script's Infisical run
  injects. `--rerank=off` makes no model calls. `--baseline=composio` calls Composio's search API
  for each synthetic query.

## Structuring lane evals

Two `structuring` suites measure the circle agent's unprompted lanes on synthetic sets
(`apps/background-jobs/src/evals/structuring/{ambient,overlap}`, dispatched by
`lanes/commands.ts`, flags parsed by `lanes/args.ts`). The ambient windows and overlap pairs are
cut from the chat-structuring corpus.

```bash
cd apps/background-jobs
pnpm evals structuring ambient dry-run
pnpm evals structuring ambient run --allow-paid --out=<dir>
pnpm evals structuring ambient grid --artifact=<run.json>
```

`overlap` takes the same `dry-run` and `run [--allow-paid] [--out=<dir>]`, and
`rescore --artifact=<run.json>` in place of `grid`.

- `dry-run` makes no model call: it prints the dataset balance and the planned calls, and fails
  with `LaneDatasetError` when the set misses its minimums.
- `run` prints its estimate and stops unless it gets `--allow-paid`, then asks the model, writes
  `run.json` to `../../.claude/experiments/structuring-<suite>/<timestamped name>/` (or `--out`)
  and prints the report.
- `grid` (ambient) and `rescore` (overlap) re-read an artifact with no network call and
  warn when its dataset, question or prompt version differs from the code's.

| Suite | Dataset | Model | Reports |
| --- | --- | --- | --- |
| `ambient` | `AMBIENT_WINDOWS` (`AMBIENT_WINDOWS_VERSION`): labelled windows with the expected `look` and labels, at least 120 windows, 10 per label, 8 with instructions, look share 40% to 60% | Jev through `askJevAboutConversation` on `AI_CIRCLE_AGENT_AMBIENT_JEV_MODEL`, the production questions | Each question at 0.5 against its label, then per level the `jevThresholds` with the best recall at the level's look precision target (at least 5 looks, ties to the stricter point), to apply in `circleChat/proactive/levels.ts` |
| `overlap` | `OVERLAP_PAIRS` (`OVERLAP_PAIRS_VERSION`): pairs labelled `same`, `related` or `different`, at least 4 each, plus at least 3 stopped by the private circle gate | The production `same_topic` route, prompt (`sameTopicPromptParts`) and schema through `callModel` on cards built from the corpus, because `judgeSameTopic` reads Prisma | The "same" confusion at 0.8, 0.85 and 0.9 (each level's overlap confidence), a failed judge counting as no match |

The ambient run calls Jev directly, so it never reads or adds to the
`AMBIENT_JEV_DAILY_CALLS_CAP` counter, and it refuses to start a paid run without
`TYPESAFE_API_KEY` (`requireJev`). Ambient and overlap artifacts record `CORPUS_VERSION`, because
a corpus bump changes the windows and pairs.

## Home brief

`home-brief` (`apps/background-jobs/src/evals/homeBrief`) measures the "While you were away"
brief on 7 synthetic fixtures (`fixtures/NN-name.json`, no customer data): story moves alone,
story moves among conversation moves, a move that went Quiet, more story moves than the brief
keeps, long titles, a story whose reason was cleared, and a story beside a conversation on the
same theme.

```bash
cd apps/background-jobs
pnpm evals home-brief validate src/evals/homeBrief/fixtures
pnpm stack exec -- ../../node_modules/.bin/infisical run --env=dev -- sh -c '
  env REDIS_URL="${STACK_REDIS_URL:-$REDIS_URL}" APP_STAGE=local-dev \
      pnpm evals home-brief run src/evals/homeBrief/fixtures --runs=1 \
      --out=../../.claude/experiments/home-brief/run.json'
```

`run` is a subscription-class command: it writes on the local Claude Code or Codex subscription
by default (the light pick, `gpt-6-luna` or `claude-sonnet-5-5`, through
`evals/stories/routes/logins.ts`; `--provider=AnthropicClaudeCode|OpenAICodex` pins one) at no
marginal cost, and records the provider and model that ran in `identity.model`. The production
`HomeBriefModel` on OpenRouter runs only with `--provider=OpenRouter --cap=<usd> --allow-paid`,
which prints the estimate and refuses above the cap.

- Each fixture's stories go through the production selection (`latestStoryChanges` and
  `storyPhaseEventOf` in `home/briefStories.ts`: the latest change per story, Quiet left out, the
  four newest kept) and join its events in the order `loadHomeBriefEvents` uses. `run` sends them
  through the production prompt and schema (`HOME_BRIEF_PROMPT_VERSION`), on the subscription
  model or, with the OpenRouter opt-in, the production `HomeBriefModel` (`HOME_BRIEF_MODEL`), and
  keeps the sentences the production `citedSentences` keeps.
- `validate` makes no model call. It fails when a fixture's expected cited stories aren't what
  the production selection keeps, when an expected absent story is kept, when a story is neither,
  or when the rendered prompt shows a story or change id, and prints a token estimate per fixture.
- `run` scores, per fixture and run: every expected story cited by some sentence to the story;
  no citation of a story outside the input and no cited or named absent story; the sentence count
  (at least the smaller of `HOME_BRIEF_MIN_SENTENCES` and the event count, at most
  `HOME_BRIEF_MAX_SENTENCES`) and at most 30 words a sentence; and the voice (`proseViolations`,
  "Rei" on its own, exclamation marks). The artifact holds the identity, integrity, the summary
  with summed `costUsd`, and every output. `--runs` takes 1 to 5.

## Before any run

1. Run the domain's fixture and schema validation commands.
2. Identify whether the command is model-free or model-backed from its command module.
3. For a model-backed run, record provider, model, reasoning, prompt and judge versions, corpus,
   run count, expected calls, concurrency, and estimated cost.
4. Obtain explicit approval before private fixture content leaves the machine.
5. Write the artifact to an ignored location.

## Interpret command classes

| Class | Typical use | External model |
| --- | --- | --- |
| validate | fixture or schema decode | No |
| replay | current deterministic logic against saved outputs | No |
| rescore | current scoring logic against saved alignments | No |
| render | deterministic downstream representation when implemented that way | Check domain |
| run, corpus, profile | current model behavior | Yes |
| rejudge | current semantic judge behavior | Yes |

The domain implementation is authoritative when a command does not fit this table.

## Handler classes

`evalCli.ts` dispatches a command through three resolvers in order, and a command that matches in
more than one domain is rejected:

| Class | Layers provided | Use for |
| --- | --- | --- |
| `withoutModel` | `BunFileSystem`, `BunPath`, `FetchHttpClient` | Decoding, replaying, rescoring, ranking, and any public HTTP read such as a price catalog |
| `withModel` | the base plus `OpenRouterLive` and `AiObservabilityDisabled`, scoped | Anything that calls a model on the Reintersect key |
| `withSubscription` | the with-model layers plus `EvalSubscriptionLive` (Redis, the Redis key-value store, `FetchHttpClient` and `LocalUserModelCredentialsLive`), scoped | Anything that reads the machine's own `claude` or `codex` login, whether or not it calls a model |

`FetchHttpClient` sits in the base layers, so a model-free command may make an HTTP request. A
`withSubscription` command needs `REDIS_URL`, so it runs through `pnpm stack exec`. A domain that
has no subscription commands returns `Option.none()` from that resolver.

Flags are parsed with `parseEvalFlags` from `#evals/flags`, which splits `--key=value` tokens from
positionals; `--out=` and `--catalog=` are read that way. `--only` is the exception: `evalCli.ts`
strips it before dispatch and writes `DECISION_EVAL_ONLY`, which the shared corpus reader consumes.

## Add a domain

1. Give the domain a focused directory under `apps/background-jobs/src/evals/`.
2. Define a static command adapter with:
   - a domain name and usage string
   - a model-free command resolver
   - a model-backed command resolver
   - a subscription command resolver, or `Option.none()` when the domain has none
3. Register it in the `domains` array in `evalCli.ts`.
4. Keep fixture decoding, metrics, and output types owned by the domain.
5. Reuse truly generic corpus, usage, retry, and artifact helpers; do not import another domain's
   semantics.
6. Add parser and dispatch tests for valid commands, missing arguments, collisions, and model
   boundaries.
7. Add a routed domain reference here only after the command surface exists.

Prefer static, searchable registration. A new domain should not require generated dispatch or
dynamic module discovery.

## Current genericization gaps

- `DECISION_EVAL_ONLY` and `DECISION_EVAL_CONCURRENCY` are read by shared corpus helpers.
- `--only` is translated to the Decisions-specific selector before domain dispatch.
- The live model layer is currently `OpenRouterLive` for all model-backed matches, including the
  subscription class, where it is the judge's and the fallback route's client.

Treat these as refactoring constraints for a second domain. Do not teach new domains to copy the
Decisions names, and do not rename them as part of an unrelated prompt experiment.

## Artifact and exit integrity

An exit code is insufficient evidence of a valid model run. Before scoring, confirm:

- selected and completed fixture counts
- failed and invalid outputs
- repair and retry counts
- expected and completed judge calls
- non-zero usage for completed model calls
- model, prompt, judge, schema or tool, corpus, metric, and code identities

Keep bulky run JSON, transcripts, and judge traces ignored or in approved experiment storage.
Commit only curated, non-sensitive summaries or manifests for meaningful baselines.
