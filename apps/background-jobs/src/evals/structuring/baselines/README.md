# Structuring evals

The `structuring` eval domain measures how circle chat is structured into conversations. It runs
the pure cascade from `@reintersect/chat-structuring` unchanged: the tier-0 rules, the tier-1
scorer, dormant-card retrieval and the `simulate` replay, which feeds messages through the link
micro-batch (8 messages, 600 ms quiet or 2 s after the first; 1 s fixed before 2026-10-13), the tier-2 batch window (quiet 20 s, max 45 s, 10 messages) and the
50 s re-check, with hysteresis (+0.15 and at least 0.6) and the 10-minute freeze. The worker adds
loaders and writers around the same functions.

## Corpora

| Corpus | What it is | Source |
| --- | --- | --- |
| `fixtures` | The 18 hand-written `ChatScript`s in `packages/chat-structuring/src/corpus` (about 1,530 messages, invented people, `CORPUS_VERSION`). Since `2026-10-22.1` two of them, `active-drift` and `customer-returns`, reproduce the placement failures found in prod circles from 2026-10-14 to 10-22 with synthetic text: new topics swallowed by the active conversation, missed returns under another name, personal chatter filed as work, media-only and exclamation messages, and a new member's welcome. Three more, `step-three-dropoff`, `checkout-incident` and `reopened-across-circles`, came with the circle agent's proactive lanes: an overlap between two public circles, an incident nobody picks up and a Decision reopened from another circle | In the repo |
| `irc` | The annotated `train` (153 files, 67,463 messages), `dev` (10 files, 2,500 messages) and `test` (10 files, 5,000 messages) windows of the Ubuntu IRC disentanglement corpus, converted to `ChatScript` | Downloaded by `irc import` |
| `interleave` | The single-circle fixture threads, three to a circle, interleaved with a fixed seed and six small-talk lines each (5 circles, about 1,350 messages, `INTERLEAVE_VERSION`). Synthetic; it stands in for the internal-thread interleave until `interleave build` exists | Built from the fixtures |
| `golden` | Not built yet; the flags reject it | |

`irc import` downloads `jkkummerfeld/irc-disentanglement` at the pinned commit
`82ed04f9627a45d0d6f2ec3c8683c88eb408a0d5`, checks every file against the sha256 in
`irc/manifest.ts`, and converts each window into one `ChatScript`:

- only annotated messages (line 1000 onwards) become messages; earlier context lines are dropped,
  but reply links through them still join conversations;
- a conversation is a connected component of the reply links, named `c<lowest line>`; there are no
  titles to learn from, so each gets a neutral `#ubuntu <date> thread <n>`;
- system lines (joins and quits) stay in, as Kummerfeld's scorer keeps them;
- a leading `nick:` or `nick,` becomes a mention, the only addressing IRC has;
- reply links are never copied into `replyToId`: they are the gold, not an input.

Everything lands in `.claude/experiments/structuring-irc/` (git-ignored) with a `LICENSES.md` and a
`manifest.json`. Nothing from it is committed.

### Attribution

The Ubuntu IRC data is CC BY 4.0 (code ISC): Kummerfeld, Gouravajhala, Peper, Athreya,
Gunasekara, Ganhotra, Patel, Polymenakos and Lasecki, "A Large-Scale Corpus for Conversation
Disentanglement", ACL 2019, https://github.com/jkkummerfeld/irc-disentanglement. Cite it in any
report built on these numbers.

## Commands

All commands are model free unless they say otherwise, and run from `apps/background-jobs`:

```bash
pnpm evals structuring validate
pnpm evals structuring status run
pnpm evals structuring settled run
pnpm evals structuring cards run
pnpm evals structuring settled rescore <run.json>
pnpm evals structuring status rescore <run.json>
pnpm evals structuring assign run --corpus=fixtures --pipeline=cascade --offline
pnpm evals structuring assign tune-scorer --corpus=fixtures
pnpm evals structuring irc import [--splits=train,dev,test] [--force]
pnpm evals structuring assign tune-scorer --closed-loop [--train-files=8] [--sweeps=2]
pnpm evals structuring assign run --corpus=irc --split=test --pipeline=cascade --offline [--weights=<tune.json>]
pnpm evals structuring assign run --corpus=fixtures --pipeline=cascade --offline --parity [--scorer-dir=<dir>]
pnpm evals structuring assign run --corpus=fixtures --pipeline=frontier --scripts=active-drift,customer-returns   # estimate only; a subset to iterate on
pnpm evals structuring assign run --corpus=irc --pipeline=frontier            # estimate only
pnpm stack exec -- pnpm --filter @reintersect/background-jobs evals structuring assign run --corpus=irc --pipeline=frontier --allow-paid
pnpm stack exec -- pnpm --filter @reintersect/background-jobs evals structuring assign run --corpus=fixtures --pipeline=both --allow-paid
pnpm evals structuring assign run --pipeline=frontier --backfill-batch=15 --dry-run     # import backfill shape, no model call
pnpm stack exec -- ../../node_modules/.bin/infisical run --env=dev -- sh -c 'env REDIS_URL="${STACK_REDIS_URL:-$REDIS_URL}" APP_STAGE=local-dev pnpm evals structuring assign run --pipeline=frontier --backfill-batch=15'     # local Codex subscription
pnpm evals structuring assign run --pipeline=frontier --backfill-batch=15 --route=openrouter     # estimate only
pnpm evals structuring assign compare --a=<run.json> --b=<run.json>
pnpm stack exec -- pnpm --filter @reintersect/background-jobs evals structuring shadow-report [--since=YYYY-MM-DD] [--until=YYYY-MM-DD] [--team=<circle id>] [--org=<organization id>]
pnpm evals structuring promise dry-run
pnpm evals structuring promise run --set=tuning|heldout [--door=cue|production]     # estimate only
pnpm stack exec -- pnpm --filter @reintersect/background-jobs evals structuring promise run --set=tuning|heldout --allow-paid
pnpm evals structuring promise rescore --artifact=<run.json> [--min-confidence=<0..1>]
pnpm evals structuring promise replay --inputs=<rows.jsonl> --labels=<labels.jsonl> --promises=<promises.jsonl>     # estimate only
pnpm evals structuring promise replay --inputs=<rows.jsonl> --labels=<labels.jsonl> --promises=<promises.jsonl> --allow-paid [--out=<dir>]
pnpm evals structuring promise check-replay --inputs=<rows.jsonl> --labels=<labels.jsonl>     # estimate only
pnpm evals structuring promise check-replay --inputs=<rows.jsonl> --labels=<labels.jsonl> --allow-paid [--out=<dir>]
pnpm evals structuring replay settled|status --inputs=<rows.jsonl> --labels=<labels.jsonl>     # estimate only
pnpm evals structuring replay settled|status --inputs=<rows.jsonl> --labels=<labels.jsonl> --allow-paid [--out=<dir>]
pnpm evals structuring ambient dry-run
pnpm evals structuring ambient run                                              # estimate only
pnpm evals structuring ambient grid --artifact=<run.json>
pnpm evals structuring overlap dry-run
pnpm evals structuring overlap run                                              # estimate only
pnpm evals structuring overlap rescore --artifact=<run.json>
```

- `ambient` and `overlap` measure the proactive lanes (see the proactive lane evals section
  below). `run --allow-paid` calls Jev (ambient) or the `same_topic` route (overlap); `dry-run`,
  `grid` and `rescore` make no calls.

- `promise dry-run`, `promise run` and `promise rescore` measure the promise detector (the
  `promise` task from DM extras), not conversation structuring. A run sends a hand-labelled set
  (248 tuning and 112 held-out windows since set `2026-10-22.1`, from DMs, circle chat and calls,
  some with a promise stored earlier, `PROMISE_SET_VERSION`) through the production `extractPromises` unchanged, keeps every
  candidate the model returned, and prints precision, recall, due-date accuracy, how changes and
  closures of earlier promises ended, a confidence sweep and a gate verdict as its last line. `dry-run` and `rescore` call no model. `run` and `rescore` exit non-zero when the
  held-out gate fails or the run can't be judged. The set is hand-written synthetic text:
  a pass has to be followed by an audited sample of real promise rows before pushes go on. The
  authority for the labels, the metrics and the gate is "Promise eval" in
  `docs/architecture/circle-chat.mdx`; the code is in `src/evals/structuring/promise/`.

- `promise replay` re-runs logged production `promise` calls through today's extractor and maps
  the result to audited promise rows by line; `promise check-replay` re-runs logged
  `promise_check` reads through today's check prompt, cut-offs and verdict rules and scores them
  against labelled verdicts. Both read production text: keep the files and artifacts out of Git.
  Both are described under "Promise eval" in `docs/architecture/circle-chat.mdx`.

- `replay settled` and `replay status` replay logged production card task calls, so a prompt
  change is measured on the inputs production sent and at production's base rate. `--inputs` is
  JSONL with one `CardTaskLog` row per line, `{ "id", "task", "createdAt", "promptVersion",
  "input", "output", "outcome", "fallbackReason" }`, `input` exactly as logged. `--labels` is
  JSONL with the expected answer per row id: settled `{ "id", "agreed" }` plus, for event
  scoring, optional `postId` (defaults to the card id), `class` (agreed, revived, principle,
  opinion, pushback, logistics, answer_ack, self, task_accept, status_ack, no_proposal or joke),
  `hard`, `proposalIds`, `acceptIds` and `alternateIds` (`[[proposalId, ...acceptIds]]`), status
  `{ "id", "phase", "waitingOn" }` with `phase` one of discussing, waiting, agreed, done or doing
  (done and doing count as misses until the status task can answer them) and `waitingOn`
  optional. Both files and the artifacts hold production text: keep them out of Git. Inputs decode
  with the production schemas; a row that doesn't is listed by line and id, without its content.
  Only labelled rows are replayed. The prompt is rebuilt with the production builders
  (`settledPromptParts` at the logged `ask.atMs`, `statusPromptParts` at the row's `createdAt`)
  and sent through `runCardTask` on the production route (`:floor` and tiers stripped, no shadow)
  with AI privacy on, so the checks and the single repair match the worker. Settled then runs the
  record chain: the ask under the current rules (`settledAsk` without `lastAsk`; a row the rules no
  longer ask records nothing and makes no call), `settledVerdict` (the code gate
  `agreedProposals` and `anchoredAgreement`) and `resolveCardStatus(...).recorded`, once with
  messages only as acceptances and once with agreeing reactions too (production). It reports, on
  all rows and again without the `hard` rows, P, R and F1 for each stage of the production gate (a
  passing proposal in the model's answer, validated, anchored, recorded), row P/R for both gates,
  and event P/R: an event is a recorded proposal per post with repeated asks merged, and it is
  right when, in the same post, its proposal is a labelled agreement's proposal or acceptance, or
  one of its own acceptances is. Event false positives and missed agreements print with their rows
  and label classes. `--answers=<rows.jsonl>` reuses the answers of an earlier run of the same
  prompt (only rows it lacks are asked, nothing checks the prompt version) and `--concurrency=<n>`
  lowers the call rate. Status resolves the valid answer through
  `resolveCardStatus` and reports phase accuracy, per-phase P/R, Waiting on P/R over (row,
  person) pairs and done P/R, for the final card reading and for the model's own answer.
  Integrity counts print before the metrics, and the estimate prints before any call; without
  `--allow-paid` it stops there. Artifacts go to
  `.claude/experiments/structuring-replay/<task>-<ms>/`: `run.json` (route, production gate, file
  hashes, prompt versions, counts, metrics) and `rows.jsonl` (raw answers, check problems and gate
  results per row, for rescoring without calls). The log lacks a few inputs,
  which the replay approximates: `heardSinceMs` is the state's `phaseChangedAtMs`; settled has no
  circle status labels for the card block and resolves without the same refresh's status answer;
  status has no `agreementCleared` and no same refresh settled answer. The code is in
  `src/evals/structuring/replay/`.

- `shadow-report` reads the placement and correction logs of a stack database, so it runs through
  `pnpm stack exec`; it calls no model. It reports, per pipeline, the place-pass escalation rate,
  cost per 1,000 messages, call latency and first and final label latency; primary against shadow
  agreement per pass; the cascade's EM-F1 against the frontier's final labels; and each pipeline's
  accuracy against the person corrections that followed it. `--since` defaults to seven days ago.
  The artifact lands in `.claude/experiments/structuring-shadow-report/`.

- `validate` decodes every corpus script, checks gold coverage, interleave determinism, the tier-0
  rules (fires and precision against gold context), the tier-1 scorer on teacher-forced examples,
  the status machine on every decided, doing and done expectation (the conversation's events up
  to that point, plus a chat done or doing inference when the Done or Doing chat rule is met by
  then), metric parity with Kummerfeld's
  `conversation-eval.py` on the six-message fixture, and the IRC checksums when the cache exists.
  Decode, interleave, parity and checksum problems fail the command; rule precision under 0.8 and
  status-machine mismatches are warnings.
- `status run`, `settled run` and `cards run` score the card tasks. Offline (the default,
  `--pipeline=rules`), the system is the package rules the product uses before or instead of a
  model:
  - `status run` replays each corpus conversation up to every status expectation (116 snapshots):
    message, reaction, work, Decision, call and status-correction events through the status
    machine, plus a rule inference (`deriveWaitingOn`, then `latestAgreement`) whenever its reading
    changes. Gold membership is used, so this measures status, not placement. It reports status
    accuracy (phase and Waiting on both right), phase accuracy, per-phase P/R/F1 with macro-F1, and
    Waiting on P/R over (snapshot, person) pairs.
  - `settled run` scores Agreed detection. Positives are the 68 decided Decisions extraction
    fixtures (`src/evals/decisions/fixtures/extraction`) and the corpus Agreed moments; negatives
    are synthetic: each decided fixture's opening message followed by the proposer agreeing with
    themselves or by someone else pushing back, and each corpus moment cut just before the first
    backing from someone other than the proposer. A third source, `heldout`
    (`settled/heldout/`, `HELDOUT_VERSION`), is 41 hand-written conversations with their own people
    and topics: 25 negatives weighted towards the class the settled model gets wrong (an agreement
    word or 👍 on finished work, a status fact, an opinion, a passing point or an answered question,
    agreement before anyone else backs, and a proposal agreed and then pushed back on) and 16
    positives, 10 of them weak tokens on real proposals ("👍" on "let's ship the calendar sync on
    tuesday", "perfect" on "I'll take the Node 26 upgrade, ok?"). Each case states whether the
    rules find a settled candidate, and a unit test holds it to that. Held-out cases are for
    reporting only: never tune wording or thresholds on them. A fourth source, `blind`
    (`settled/blind/`, `BLIND_VERSION`), is 50 more hand-written conversations (22 Agreed, 28 not)
    from six invented small teams, written on 2026-10-11 by an agent under a blind rule: it never
    opened `circleChat/agreed/`, the held-out cases or the Jev notes, and labelled every case from
    the product meaning of Agreed alone (it had read the package act and status rules). Borderline
    cases carry `hard: true`; there is no `candidate` claim. Beside the held-out kinds it adds
    `partialOpenQuestion`, `sarcasm` and `earlierProposal` (agreement to a proposal a later one
    replaced) as negatives and `buriedAgreement` and `counterAgreed` as positives. It is report
    only, like `heldout`: `settled rescore` shows it as its own group, and nothing is tuned on it.
    The rules system says yes when an undisputed `agreedCandidates` exists. It reports precision
    against the 0.9 gate, recall, F1, per source and per kind, and evidence recall on the corpus
    moments.
  - `cards run` compares titles (one gold title per corpus conversation, at the end of each script) and
    lines (the gold `line` on each status expectation, at its time) with a lexical content-word F1
    and the `cardTitleViolations` and `cardLineViolations` checks on both the prediction and the
    gold. Offline, the title is the first message cut at a word and the line the latest message.
  - `--pipeline=frontier` builds the contract inputs (a card from the conversation, at most 40
    messages, people names, the status set) and prints an estimate first: calls, prompt characters
    over 4 as input tokens, an output and reasoning allowance per call, priced from the OpenRouter
    catalogue for the routes `loadTaskRoute` returns (`status` and `settled` on
    `openai/gpt-6.1-sol` low, `title` and `line` on `openai/gpt-6-luna` low unless
    `AI_STRUCTURING_<TASK>_{MODEL,REASONING}` say otherwise, so a model arm is one env override;
    `evals/structuring/routes.ts` strips `:floor`, `:nitro` and `AI_STRUCTURING_<TASK>_TIER`, so no
    eval runs on flex, priority or ultrafast). Without
    `--allow-paid` it refuses after the estimate, with no credentials needed. With it, it runs the
    eval prompts (`STRUCTURING_EVAL_CARD_PROMPT_VERSION`) and checks outputs with the package
    validators: a `status` output with violations is dropped, a `settled` yes with violations counts
    as no. `cards` grades each title and line with a judge pinned to `openai/gpt-5.6-sol` at low
    reasoning (never Sonnet): same meaning 1 to 5 and specific yes or no. The eval prompts stand in
    for the worker's card-task prompts until those exist. Artifacts land in
    `.claude/experiments/structuring-{status,settled,cards}/`.
  - The frontier `settled run` and `status run` call only the settled and status models. Agreed is
    the production code gate alone, as in the worker: `settledVerdict` records an agreement when the
    proposal the settled answer names passes `agreedProposals` and `anchoredAgreement`. Jev no
    longer gates Agreed, so neither run asks it. `settled run` records the settled answer and the
    gate per row (`trace.answer`, `trace.gated`, `trace.trigger`) and prints P, R and F1 per source;
    `status run` records the status and settled answers per snapshot (`snapshots`).
  - `settled rescore` and `status rescore` read a frontier artifact with no network call.
    `settled rescore` recomputes the production gate (`trace.gated` and `trace.trigger`) with the
    current rules from the recorded settled answers, lists the examples whose gate or trigger moved,
    and prints P, R and F1 per source for "settled, any example" and "settled, as production asks",
    so the second follows rule changes without a paid run. `status rescore` replays the stateful
    simulation from the recorded snapshots under the current code and prints the status score.
- `assign run --pipeline=cascade --offline` replays each script through `simulate` with tiers 0
  and 1 only (TF-IDF similarity, TF-IDF dormant retrieval). The batch pass stands in for tier 2 with
  the scorer's best guess (`tier1:fallback`, provisional); the re-check rescores with the firm rules
  only.
- Without `--offline` the cascade's batch pass is tier 2: the production assign route
  (`runFrontier`) on `loadTierTwoRoute`, relabelled `tier2:assign`. `--pipeline=frontier` sends the
  place and re-check passes through the same route on `loadTaskRoute("assign")` (re-checks at
  `AI_STRUCTURING_ASSIGN_RECHECK_REASONING`) under the window `STRUCTURING_EVAL_FRONTIER_WINDOW`
  picks (`production`, the default: quiet 0.6 s, max 2 s, 8 messages; `wide`: the 2 s / 6 s
  `FRONTIER_SIMULATION` every earlier frontier run used), with promise acts as
  `AI_STRUCTURING_ASSIGN_PROMISE_ACTS` sets them, and applies nothing at the batch pass, as
  production does. `--pipeline=both` runs both on the same corpus. `--scripts=<id,id>` (fixtures, or IRC as `irc-<split>-<file stem>`) runs a subset of the scripts, with retrieval still built over
  the whole corpus, and the artifact records `scriptIds`. Use it to iterate on a prompt, and compare
  prompts only on full runs.
- A pipeline that calls a model first replays the corpus with the offline cascade standing in for
  the model, builds every production prompt it would send and prints the call count and price from
  the OpenRouter catalogue; without `--allow-paid` it stops there.
- `--backfill-batch=<1..50>` (with `--pipeline=frontier` only) replays each script the way the chat
  import backfill places history (`chatImport/structure/pass.ts`, `targets.ts`, `context.ts`)
  instead of through the live windows, so the batch size `STRUCTURE_PLACE_BATCH` sets (15 in
  production) can be measured.
  Code: `src/evals/structuring/backfill/`.
  - Order: one lane per circle; 7-day weeks back from the script's newest message, newest week
    first, at most 13; inside a week the oldest `n` messages never yet targeted, plus any unplaced
    reply parent from an older week, then a recheck of the first `n` unsettled targets that are
    unplaced or small talk (a message filed in a conversation has a post, which
    `loadRecheckTargets` skips), with the next 20 lines as lookahead at the recheck reasoning.
  - Request: the stream is the 45 newest lines up to the batch's last message plus the targets
    (`STRUCTURE_STREAM_WINDOW`, the default), so a full batch of `n` leaves about `45 - n` lines of
    earlier chat (30 at 15, 20 at 25), and `--stream-window=<n..200>` changes the window in the
    replay; labels only from filed lines in that window, never the targets; live cards are
    conversations active within 2 hours before the first target and started by 48 hours after the
    last, or named by a label, with their dates clipped to the last target; the rest go to the
    TF-IDF dormant retrieval; `atMs` is the last target's real time. Messages carry their final
    text and reactions, as an import does; person corrections in the scripts are not replayed.
  - Call: the production assign prompt with promise acts off (`assignPromptVersion(false)`, as the
    backfill sends), the production parser and inline reply prior, and one repair on unparseable or
    invalid answers, mirrored from `runFrontier` in `backfill/call.ts`. Every answer applies (the
    targets carry no label in their own request, so `decideMove` says place).
  - Route: the local Codex subscription by default, `subscription:OpenAICodex:gpt-6.1-sol:low`
    (the production assign model and effort; the recheck uses
    `AI_STRUCTURING_ASSIGN_RECHECK_REASONING`, medium). `--route=subscription:<provider>:<model>:<effort>`
    picks another local login and model (`low`, `medium`, `high` or `xhigh`); `--allow-paid` with a
    subscription route is an argument error. `--route=openrouter` runs the production OpenRouter
    route (`loadTaskRoute("assign")`) and keeps the estimate-then-`--allow-paid` rule. A
    subscription run reads Redis and the local login, so it runs through `pnpm stack exec` and
    Infisical as the Stories evals do, and it still sends the fixtures to OpenAI or Anthropic.
    `--concurrency` (default 2 on a subscription, 4 on OpenRouter) runs scripts in parallel; batches
    inside a circle are always sequential.
  - `--dry-run` makes no model call: the offline cascade stands in for the model and the run
    prints the place calls (exact) and recheck calls (only a guide; the cascade leaves far more
    messages unsettled than the model) with prompt tokens.
  - Artifact: `run.json` in `.claude/experiments/structuring-assign/<corpus>-frontier-backfill<n>-w<window>-<ms>/`
    with the usual scorer files, plus the batch, stream window, route, calls by pass, repairs,
    unparseable and invalid answers, messages left unplaced, recheck batches and messages, input,
    cached, output and reasoning tokens, provider cost, per-call latency p50 and p90 by pass, mean
    earlier chat lines and cards per place call, and wall time. A failed call or an out-of-target
    placement fails the run after the artifact is written.
  - `assign compare --a=<run.json> --b=<run.json>` prints both runs' quality (in-repo, and the ML
    scorer's `frontier:final` when both have it) and calls, tokens, cost and latency with B - A
    deltas, and warns when corpus, scripts, prompt, route, scorer authority, concurrency or stream
    window differ.
  - Not modelled: production's dormant search only finds imported conversations after the cards
    phase indexes them (the TF-IDF retrieval sees every earlier conversation at once), card
    refreshes and retitles between weeks, the import's message source (fixtures stay `native`),
    lane retries and abandonment.
- Every run writes `run.json`, `gold.jsonl`, one `retrieval.<pipeline>.jsonl` and one
  `predictions.<system>.jsonl` per system (`<pipeline>:final`, `:arrival`, `:recheck`, with `:`
  written as `-`) to `.claude/experiments/structuring-assign/<corpus>-<pipeline>[-offline]-<ms>/`,
  then scores each pipeline with the ML package's scorer (see Metrics). `run.json` keeps each
  pipeline's model calls by pass, failures by tag, unpriced calls, cost and latency. The frontier
  headline prints its gates as pass or FAIL; a failed model call, a paid pipeline with no call, or
  an out-of-target placement fails the run after the artifact is written.
- `assign tune-scorer` grid-searches feature-group multipliers, pseudo-card biases and the accept
  and margin thresholds on teacher-forced tier-1 examples. It keeps escalation at or under
  `--max-escalation` (0.4) and maximises accepted precision. It writes
  `.claude/experiments/structuring-tune/<corpus>-<ms>.json`; pass it back with `--weights=`.
- `assign tune-scorer --closed-loop` tunes the weights that decide NEW against an existing card
  (`new.bias`, `new.maxSim`, `card.simCard`, `card.recency`, `card.turnTaking`,
  `card.sameAuthorPrev`, `inBatch.bias`) and then the accept and margin thresholds, by coordinate
  search over `--sweeps` passes. Every candidate runs the full `simulate` (arrival, batch,
  re-check), so compounding errors count; a configuration is never evaluated twice. It tunes on an
  evenly spaced sample of `--train-files` IRC train windows plus all of IRC dev, never on IRC test
  or the fixtures. The objective is final exact-match F1 (in-repo, which matches the ML scorer
  exactly), then Shen-F as the tie-break (1-1 needs a Hungarian matching per stream and is left to
  the report), subject to escalation at or under 0.4 and small-talk precision at or above 0.9 when
  the tuning set has small talk (IRC has none). A weight step that breaks the escalation limit is
  retried once at the loosest thresholds (accept 0.3, margin 0.05), since a higher NEW bias spreads
  probability across more candidates. It writes
  `.claude/experiments/structuring-tune/closed-loop-<ms>.json` with the overrides, the trace and the
  diff against `weights.ts`; `assign run --weights=` applies it to a held-out run.

## Proactive lane evals

Two small suites calibrate the proactive lanes. Each validates its labelled set in `dry-run`,
writes one `run.json` per paid run under `.claude/experiments/structuring-<suite>/`, and scores
stored answers again with no calls.

- `ambient` (`ambient/windows/*`, `AMBIENT_WINDOWS_VERSION`): 175 conversation windows cut from
  eight corpus scripts, each built with the production `ambientJevState`. Labels mark which of
  `ask`, `revisit`, `incident`, `to_agent`, `handled` and `social` are true and whether Reintersect
  should look; a look is an unhandled signal that isn't chatter, and the set check enforces it. 15
  windows carry circle instructions, including near misses whose instructions don't apply. A run
  asks the production `ambient/questions.ts` once per window through `askJevAboutConversation`;
  `grid` sweeps look, handledMax and socialMax and prints, per level, the operating point with the
  best recall at that level's `lookPrecisionTarget` (Low 0.9, Medium 0.8, High 0.65, at least 5
  looks), ties going to the stricter thresholds, as a proposed `jevThresholds` table.
- `overlap` (`overlap/pairs.ts`, `OVERLAP_PAIRS_VERSION`): 21 cross-circle pairs labelled `same`,
  `related` or `different`, including near misses and four pairs into the private Leadership circle
  of `same-topic-two-circles`. Private pairs stop at `overlapCircleReason`, as in the lane, and never
  reach the judge. The rest go through the production `same_topic` prompt, schema and route; the
  report gives precision and recall of `same` at 0.8, 0.85 and 0.9, the levels' overlap
  confidences.

The eval calls the inner Jev and judge paths directly, so it never reads or adds to the
`AMBIENT_JEV_DAILY_CALLS_CAP` or spend counters, and it needs no database or Meilisearch.

## Metrics

**The ML package's scorer is the authority.** `machine-learning/message-thingey-2000` owns the
single Python scorer, verified number for number against Kummerfeld's `conversation-eval.py`.
`assign run` calls it once per system through Effect's `Command`:

```bash
uv run --directory machine-learning/message-thingey-2000 score --gold gold.jsonl \
  --pred predictions.cascade-final.jsonl --retrieval retrieval.cascade.jsonl --json
```

and reports the `all` group as the headline: exact-match F1 (singletons skipped), with resumption
accuracy and retrieval recall@6 (dormant) beside it, then 1-1, VI, ARI, AMI, Shen-F, Local-3,
accuracy and small-talk P/R per system. `--scorer-dir` points at another checkout of the package.

When the directory or `uv` is missing, the run prints the in-repo metrics from
`@reintersect/chat-structuring` under the header "provisional (in-repo metrics, ML scorer
unavailable)" and still exits green. `--parity` prints both side by side when the scorer is there.
The in-repo metrics stay in the package for the playground and the unit tests; they are never the
headline when the ML scorer runs.

| File | Shape |
| --- | --- |
| `gold.jsonl` | One `Stream` per stream: `{ streamId, corpus, split, messages, scoredFrom: 0, gold, people }`. Fixtures use `corpus: "fixtures"`, `split: "dev"`; interleave uses `corpus: "interleave"`, `split: "dev"`; IRC uses `corpus: "irc-ubuntu"` and its split. Gold applies person merges |
| `predictions.<system>.jsonl` | One `StreamPrediction` per stream: `{ streamId, system, assignments }`. Unfiled messages are left out (unassigned); new conversations carry minted ids, never a bare `new` |
| `retrieval.<pipeline>.jsonl` | One row per placed message: `{ streamId, messageId, candidateIds, retrievedIds }`, with candidate cards written as the gold conversation most of their messages belong to |

Stream ids are stable across runs: `fixtures:<scriptId>` (`fixtures:<scriptId>/<circleId>` for a
script with more than one circle), `interleave:<scriptId>` and `irc-ubuntu:<file stem>`, the ML package's own IRC stream id.
Message ids differ from the ML package's IRC conversion (`l<line>` here, `<stream>:<line>` there), so
join IRC on stream ids, not message ids. The ML scorer only computes retrieval recall for streams
with prior cards, and these streams have none, so its `R@6d` is empty; the in-repo `R@6` covers
dormant cards that formed inside the stream.

The in-repo (provisional) columns:

| Metric | Definition |
| --- | --- |
| EM-F1 | Exact-match conversation F1 on final labels, singletons excluded (Kummerfeld), small talk as singletons, pooled over streams (one per script and circle) |
| EM-F1+1 | The same with singletons |
| 1-1, VI, Shen-F | Kummerfeld's definitions, 0 to 100. Pooled 1-1 adds up the per-stream matchings (conversations never cross streams), which keeps the Hungarian step small |
| ST P / ST R | Small-talk precision and recall on final labels |
| acc@arr / acc@batch / acc@recheck / acc final | Per-message accuracy after the message's place pass, batch pass, re-check and at the end. Predicted conversations map one to one to gold by greedy overlap on final labels (the ML scorer maps each predicted conversation to its best-overlap gold instead); unfiled is wrong |
| unfiled | Share of messages without a label at the end |
| escalated | Share of non-explicit messages tiers 0 and 1 did not accept |
| R@6 | Place-pass targets whose gold conversation existed only among dormant cards, and whether a retrieved card carried it |
| resume acc | Final accuracy on messages whose gold conversation had been idle for at least 2 hours (the ML scorer instead asks whether the message continues its previous label) |
| new-topic P/R | On inline replies: predicted "new topic" (the reply ended in a different conversation from its parent) against the gold `startsNewTopic` mark |

## Gates

Offline runs exit non-zero only on integrity failures (a placement outside its targets). The plan's
gates are printed for reference:

| Gate | Threshold |
| --- | --- |
| Frontier visible | IRC EM-F1 ≥ 47.5; final per-message accuracy ≥ 0.9; small-talk precision ≥ 0.9; 0 explicit or person violations |
| Cascade, before partners | Within 3 EM-F1 points of the frontier; escalation ≤ 40% |
| Tier-1 scorer | Accepted precision ≥ 0.95 at escalation ≤ 40% |

Never report quality on the synthetic fixtures alone; gate on IRC and, once it exists, the golden
set. After the first baseline, every gate becomes "no regression of more than 2 points".

## Baselines

### 2026-10-10: card tasks, offline rules

Corpus `2026-10-10.1`, rules `2026-10-10.3`, contract `2026-10-10.4`, Decisions fixtures as of
this date. No model calls.

| Command | Headline |
| --- | --- |
| `status run` (116 snapshots) | Status accuracy 0.871, phase macro-F1 0.919; Waiting on P 0.913 R 0.913; Agreed P 0.850 R 0.630; Discussing P 0.714 R 0.893; Doing, Done, Quiet and Decided all right |
| `settled run` (256 examples, 94 agreed) | Agreed precision 0.804 (gate 0.9), recall 0.394, F1 0.529. Decisions fixtures P 1.000 R 0.309; corpus P 0.640 R 0.615; evidence recall 0.762 on 16 graded moments; every synthetic self-agreement and pushback negative right |
| `cards run` | Title token F1 0.436 (50), line token F1 0.271 (115); no check violations in predictions or gold |

The rules miss agreement reached without an agreement word (a decision stated as a plan, or a
poll answered by repeating the option), which is the `settled` model's job. The corpus negatives
that fail mostly hold an earlier, separate agreement in the same conversation.

### 2026-10-10: IRC test and fixtures, hand-set against closed-loop weights

Corpus `2026-10-10.1`, IRC `irc-ubuntu@82ed04f9627a`, contract `2026-10-10.4`, rules
`2026-10-10.2` (no same-author or emoji tier-0 rules), scorer `2026-10-10.2` (the
`reactionParent` and `reactionPrevious` features, retrieval with the last-speaker and recency
boosts; the runs were logged under `2026-10-10.1` with identical code). Offline TF-IDF, `cascade:final`, ML scorer, `all` group. "Tuned" is
`closed-loop-1791618375104.json`: 52 simulations on 8 IRC train windows plus IRC dev (6,350
messages) in 602 seconds.

| Corpus | Weights | ex P | ex R | ex F | 1-1 | VI | ARI | AMI | Shen | Loc3 | Acc | st P | res Acc (n) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| IRC test | hand-set, rules `.1` | 7.69 | 0.56 | 1.05 | 25.36 | 65.11 | 16.35 | 38.72 | 20.89 | 43.29 | 23.34 | 0.00 | - (0) |
| IRC test | hand-set | 7.69 | 0.56 | 1.05 | 25.82 | 65.00 | 16.28 | 38.62 | 21.18 | 42.89 | 23.66 | 0.00 | - (0) |
| IRC test | tuned | 6.59 | 12.39 | 8.60 | 52.52 | 82.16 | 34.57 | 56.54 | 61.59 | 80.48 | 83.32 | 0.00 | - (0) |
| Fixtures | hand-set | 0.00 | 0.00 | 0.00 | 35.91 | 71.80 | 30.20 | 49.03 | 37.49 | 44.80 | 36.16 | 93.48 | 75.00 (28) |
| Fixtures | tuned | 0.00 | 0.00 | 0.00 | 39.09 | 73.00 | 21.63 | 33.48 | 48.08 | 70.38 | 71.06 | 76.32 | 10.71 (28) |

The tuned weights raise the NEW bias from -0.5 to 2.5 and loosen accept to 0.3 and margin to
0.05, so the cascade stops filing everything into the latest card: IRC test exact-match F1 goes
from 1.05 to 8.60 and 1-1 from 25.8 to 52.5, with escalation 0.245. The fixtures show what IRC
cannot: IRC has no small talk and no two-hour resumptions, so the tuning never sees either, and
the tuned weights drop small-talk precision below the 0.9 floor (93.5 to 76.3) and start a new
conversation for most resumptions (75.0 to 10.7). The ML scorer's best-overlap accuracy rewards
fragmentation, so read 1-1 and Shen next to it. IRC has no prior cards, so its dormant recall is
empty; the in-repo recall@6 over in-stream dormant resumptions is 18 of 18 (hand-set) and 34 of
34 (tuned) on the fixtures.

Decision (2026-10-10): `weights.ts` keeps the hand-set weights. The tuned set trades small-talk
precision and resumptions for IRC gains that IRC alone cannot check, and the live tier 1 uses
embeddings and a small tier-2 model, so the offline TF-IDF scorer is not where gains come from.
The closed-loop tool stays.

Next step for closed-loop tuning: build a held-in synthetic tuning set from new seeded interleaves
of the corpus generators, kept separate from the 12 reported fixture scripts, and tune on IRC train
plus that set together so the small-talk precision and resumption constraints are active. Report
on IRC test and the fixtures as before. The ML scorer's dormant recall will also count in-stream
gap resumptions (cards quiet for 2 hours or more), not only prior cards.

### 2026-10-10: offline cascade, fixtures (not a quality claim)

Corpus `2026-10-10.1`, contract `2026-10-10.3`, rules `2026-10-10.1`, scorer `2026-10-10.1`
(hand-set weights), tiers 0 and 1 with TF-IDF, scored by the ML scorer, `all` group:

| System | ex F | 1-1 | VI | ARI | AMI | Shen | Loc3 | Acc | st P | st R | res Acc (n=28) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `cascade:final` | 0.00 | 37.92 | 71.48 | 29.43 | 49.74 | 40.01 | 52.23 | 36.33 | 43.17 | 31.60 | 42.86 |
| `cascade:arrival` | 0.00 | 37.75 | 71.28 | 28.94 | 49.81 | 40.39 | 53.14 | 34.31 | 41.21 | 30.00 | 35.71 |

Without models, the hand-set scorer files most messages into the most recent card, because
recency, turn-taking and author features outweigh a NEW with no similarity. Raising the NEW bias
fragments conversations instead. Neither gets a single conversation exactly right on these
adversarial scripts. The teacher-forced `tune-scorer` cannot see this compounding, since it scores
each message against gold context, so tuning has to move to closed-loop `simulate` runs.

### 2026-10-10: frontier, first paid baselines

Corpus `2026-10-10.1`, contract `2026-10-10.5`, `openai/gpt-6.1-sol` at low reasoning for assign,
status and settled (re-checks at the assign re-check reasoning), `openai/gpt-6-luna` for titles and
lines, judge `openai/gpt-5.6-sol` at low reasoning. In-repo metrics (the ML scorer was not present).
Costs are what the runs recorded or, where a run records none, the OpenRouter usage delta.

**Assign, production route (`--pipeline=frontier`).**

| Corpus | Calls | Failed | Cost | EM-F1 | EM-F1+1 | 1-1 | VI | Shen-F | Acc final | ST P | ST R | Resume acc |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fixtures | 1,169 | 0 | $5.62 | 62.3 | 84.8 | 94.0 | 97.3 | 95.1 | 0.951 | 0.928 | 0.872 | 0.964 (28) |
| IRC test | 5,045 | 0 | $45.78 | 66.9 | 76.4 | 90.5 | 96.9 | 92.8 | 0.796 | n/a | n/a | n/a |

Both runs had 0 placements outside their targets and label latency p50 1.8 s, p95 2.4 s. Gates:
IRC EM-F1 66.9 passes 47.5; on the fixtures final accuracy 0.951, small-talk precision 0.928 and 0
violations pass. IRC has no small-talk gold, so its small-talk gate is not applied (the CLI applied
it before this run and printed a false FAIL). IRC final accuracy is 0.796; the plan's 0.9 accuracy
gate does not name a corpus, and it passes on the fixtures. The re-check pass changed no label on
either corpus (accuracy at arrival equals accuracy after the re-check).

**Card tasks.**

| Run | Result |
| --- | --- |
| `status run`, production resolution (`resolution: production-2026-10-10`, settled run when `settledCandidate` finds one) | accuracy 0.871 over 116 snapshots, phase macro-F1 0.918, Waiting on P 0.913 R 0.913. Resolved statelessly (no agreement carried between snapshots), so it isn't comparable with `production-stateful-2026-10-11`; re-run before relying on its Agreed numbers |
| `settled run` | Agreed precision 0.894 (gate 0.9), recall 0.894, F1 0.894 over 256 examples (94 agreed); evidence recall 0.926 |
| `cards run`, line prompt `2026-10-10.1` | title meaning 3.70/5, violations 4%; line meaning 3.53/5, violations 16.5% |
| `cards run`, line prompt `2026-10-10.2` | title meaning 3.74/5, violations 6%; line meaning 3.63/5, violations 4.3%, token F1 0.383 to 0.419 |

The first frontier status run (accuracy 0.862) is not comparable: it took the status model's phase
directly, so the model's Agreed went through although production only reaches Agreed through a
confirmed settled agreement. Line prompt `2026-10-10.2` dropped "naming the people involved" and
asks for the state first: 112 of 115 lines had opened with a list of names, and every violation was
an over-long line.

Open finding: all 10 expected-Agreed status snapshots the production resolution misses have no
settled candidate, so the settled model is never asked. Every snapshot with a candidate resolves
correctly. The rules proposal tagger in front of settled, not either model, limits Agreed recall.

### 2026-10-10: implied proposals in the settled candidate gate (rules `2026-10-10.4`)

All 10 Agreed snapshots the production-resolved status run missed had no settled candidate: the
rules tagged no proposal, so the settled model was never asked. Rules `2026-10-10.4` adds implied
proposals (a message someone else's agreement answers), lets a question that also agrees seek
agreement, and adds "I like that/this/it" and "is/sounds fine" to the agreement lexicon.

| Run | Rules `2026-10-10.3` | Rules `2026-10-10.4` |
| --- | --- | --- |
| Settled candidates over the 116 status snapshots | 36 (16 of 27 Agreed) | 70 (25 of 27 Agreed) |
| `settled run --pipeline=rules` | P 0.804, R 0.394, F1 0.529 | P 0.808, R 0.628, F1 0.707 |
| of which the 204 Decision-fixture examples | P 1.000, R 0.309 | P 1.000, R 0.500 |
| `status run --pipeline=rules` | accuracy 0.871, macro-F1 0.919 | accuracy 0.905, macro-F1 0.941 |
| `status run --pipeline=frontier` (production resolution) | accuracy 0.871, missed Agreed 10, false Agreed 4 | accuracy 0.888, missed Agreed 1, false Agreed 10 |
| Offline cascade, fixtures and IRC | unchanged | unchanged |

It is a trade-off, not a clean win. Of the 10 false Agreed in the frontier run, only 2
(soc2-evidence) follow a real gold Agreed; the other 8 are false agreements, 6 of them new with
this change. The new ones come from implied proposals that propose nothing: a 👍 on a status fact
("backfill is about 2 min on the prod snapshot"), "perfect" on a finished edit, "agree" on an
opinion and "fair" on a passing point. Agreed precision over the status snapshots falls from about
0.81 (17 of 21) to about 0.72 (26 of 36), and Waiting on recall from 0.913 to 0.783, because a false
Agreed holds through the next question. Requiring two supporters for an implied proposal would
keep only 3 of the 9 recoveries, since one 👍 or "looks good" is how most real agreements land.
The frontier run cost $0.53.

Rejected (2026-10-10): defining a proposal in the settled prompt (prompt `2026-10-10.2`, "a decision
or a course of action ... agreeing with a fact, a status update, an opinion or finished work is not
agreement on a proposal"). `settled run --pipeline=frontier` went from P 0.894, R 0.894 to P 0.835,
R 0.915: correct "before agreement" negatives fell from 16 to 9 of 26, so the model called Agreed
earlier, not more carefully. Rolled back to `2026-10-10.1`; that run cost $0.57.

Follow-ups the same day:

- A separate confidence threshold for implied candidates does not help: the settled model reports
  0.97 to 1.0 for nearly everything (correct implied agreements 0.97 to 1.0, wrong ones 0.93, 0.97
  and 0.99), so no threshold separates them. The plumbing was removed; `AgreedCandidate.implied`
  stays and both frontier evals record the candidate kind and the settled confidence.
- Measured the way production gates it (settled runs only on a candidate), the settled set gives P
  0.905, R 0.606 with implied proposals against P 0.919, R 0.362 without (Decision fixtures P 1.000,
  R 0.471 against 0.294).
- Two runs of `settled run --pipeline=frontier` on the same prompt gave P 0.894 and 0.866, so read
  single-run differences of about 0.03 as noise.
- Option B (Waiting on shows during an agreement and the agreement returns after the answer;
  corpus `2026-10-10.2`) removed most of the cost:

| `status run --pipeline=frontier` | Accuracy | Agreed P | Agreed R |
| --- | --- | --- | --- |
| rules `.3`, Agreed sticky | 0.871 | 0.810 (17/21) | 0.630 |
| rules `.4`, Agreed sticky | 0.888 | 0.722 (26/36) | 0.963 |
| rules `.4`, option B | 0.931 | 0.818 (27/33) | 0.964 |

Of the 6 remaining false Agreed, 5 are agreements with something that proposes nothing ("perfect"
on an edit, a 👍 on a status fact, "fair" on a passing point) and 1 is a tagger miss: "@Juno
what's the deadline" is tagged as a completion, so no Waiting on opens. Waiting on is P 0.955, R
0.913. The run cost $0.42.

### 2026-10-11: Jev second key on Agreed

Questions `2026-10-11.1` (`circleChat/agreed/questions.ts`), heldout `2026-10-11.1`, `jev-1.13.0`.
Starting thresholds `AGREED_MIN` 0.5, `PROPOSAL_MIN` 0.5, `PUSHBACK_MAX` 0.5, chosen as neutral
midpoints before any data; the sweep below picks the shipped values.

Why: Agreed precision is under the 0.9 bar (option B status run 0.818, `settled run` 0.866 to
0.894), and 5 of the 6 false Agreed in the option B run are an agreement word on something that
proposes nothing. A confidence threshold on the settled model, two supporters and a proposal
definition in the settled prompt are already ruled out (see above). Production now records a machine
Agreed only when the settled task says yes, its code checks and anchoring pass, and Jev passes the
thresholds; Jev is asked only after that yes and fails closed.

What the paid runs record, so one run gives both systems:

- `settled run --pipeline=frontier` asks the settled model on every example as before, then works
  out what a card refresh on a fresh card would do: the rules candidate (`settledCandidate`), the
  production validation and anchoring (`settledVerdict`), recorded as `trace.gated`. Jev is asked
  once on every example with a rules candidate (about the anchored proposal when the settled answer
  confirmed one, else the asked one), so the rows hold settled alone, Jev alone and both. Examples
  with no candidate get no Jev request; production never asks there either.
- `status run --pipeline=frontier` asks Jev about every undisputed `agreedCandidates` of the card
  window at each snapshot where the settled task is planned, before the replay, and writes the raw
  status, settled and Jev answers per snapshot (`snapshots`) into `run.json`. The stateful replay
  looks Jev up by snapshot and proposal, so `predicted` is settled and Jev at the run's thresholds,
  `withoutJev` is settled alone and `withoutAgreement` has no settled answer at all.
- Both runs refuse after the estimate when `TYPESAFE_API_KEY` is unset, before any paid call,
  since every settled and Jev row would fail closed.

Commands, from `apps/background-jobs` (the estimate prints without `--allow-paid`; the paid runs
need the OpenRouter key and `TYPESAFE_API_KEY`):

```bash
pnpm evals structuring settled run --pipeline=frontier
pnpm evals structuring status run --pipeline=frontier
pnpm stack exec -- pnpm --filter @reintersect/background-jobs evals structuring settled run --pipeline=frontier --allow-paid
pnpm stack exec -- pnpm --filter @reintersect/background-jobs evals structuring status run --pipeline=frontier --allow-paid
pnpm evals structuring settled rescore ../../.claude/experiments/structuring-settled/<run>/run.json
pnpm evals structuring status rescore ../../.claude/experiments/structuring-status/<run>/run.json
```

`settled rescore` prints P, R and F1 per source (Decision fixtures, corpus moments, both together,
and heldout) for settled on any example, settled on a candidate, Jev alone, and settled and Jev,
then per-kind counts, then the threshold sweep (`agreed` and `proposal` minimums 0 to 0.9,
`pushback` maximum 0.3 to 1). The sweep is pooled over the Decision fixtures and corpus moments
only, keeps rows with precision of at least 0.9 and sorts them by recall; heldout precision and
recall are printed beside each row for reporting. When no row reaches 0.9 it prints the most
precise rows instead.

`status rescore` replays the stateful simulation for each threshold row and prints status accuracy
and Agreed precision and recall for settled alone, settled and Jev at the headline thresholds, and
the sweep sorted the same way. The replay is exact for the recorded answers, because every candidate
the simulation can anchor at a planned snapshot has a cached Jev answer. A different threshold still
changes which Agreed are recorded and so every later snapshot's state; confirm the chosen
thresholds with one more paid `status run` before quoting the stateful number, and expect about
0.03 of noise between paid runs of the same prompt.

Decision rule: pick the settled sweep row with pooled precision of at least 0.9 and the best
recall, check it against the status rescore and the heldout columns, set `AGREED_MIN`,
`PROPOSAL_MIN` and `PUSHBACK_MAX`, confirm with a paid status run, and bump
`AGREED_JEV_QUESTIONS_VERSION` whenever a question's wording changes.

| Run | Settled alone | Settled and Jev | Jev alone | Cost |
| --- | --- | --- | --- | --- |
| `settled run`, all examples | TBD | TBD | TBD | TBD |
| of which Decision fixtures | TBD | TBD | TBD | |
| of which corpus moments | TBD | TBD | TBD | |
| of which heldout (report only) | TBD | TBD | TBD | |
| `status run`, Agreed P / R | TBD | TBD | n/a | TBD |
| Chosen thresholds | | TBD | | |

**First paid run (2026-10-11, `settled-frontier-1791697706408`).** 297 settled calls on
`openai/gpt-6.1-sol` low, 106 Jev requests (0 failed closed, about $0.005). The run does not record
its own OpenRouter spend, and the shared dev key moved $3.07 over the run while other work on the key
spent about $0.45 a minute, so the run itself cost roughly $1.00 to $1.30. "Settled alone" is
production gating on a fresh card (`trace.gated` and the settled yes).

| System | Decision fixtures (204) | Corpus moments (52) | Tuning, both (256) | Heldout (41) |
| --- | --- | --- | --- | --- |
| Settled alone | P 1.000 R 0.441 | P 0.862 R 0.962 | P 0.932 R 0.585 (55 tp, 4 fp) | P 0.625 R 0.938 (15 tp, 9 fp) |
| Settled and Jev, starting thresholds 0.5 / 0.5 / 0.5 | P 1.000 R 0.353 | P 0.875 R 0.808 | P 0.938 R 0.479 | P 0.938 R 0.938 |
| Settled and Jev, first pick: `agreed` unused, `proposal` ≥ 0.15, `pushback` ≤ 0.7 | P 1.000 R 0.441 | P 0.889 R 0.923 | P 0.947 R 0.574 (54 tp, 3 fp) | P 0.938 R 0.938 (15 tp, 1 fp) |
| Settled and Jev, shipped after the status run: `agreed` unused, `proposal` ≥ 0.12, `pushback` ≤ 0.3 | | | P 0.947 R 0.574 (54 tp, 3 fp) | P 0.938 R 0.938 (15 tp, 1 fp) |

What Jev does:
- The `proposal` question carries the gain. Every heldout false Agreed that settled says yes to was
  an agreement word on finished work, an opinion or a passing point, and Jev put `proposal` at
  0.02 to 0.10 on all eight: the shipped thresholds remove all eight and keep all 15 heldout
  agreements.
- On the tuning set it costs one real agreement (`reopened-decision/queue-choice`, `proposal` 0.13).
  The true agreements with the lowest `proposal` are self-commitments and constraints ("I'll take
  the RMA", the mail slot constraint) at 0.13 to 0.26, which is why `proposal` sits at 0.15 and not
  at the 0.5 midpoint (which lost 10 real agreements).
- `pushback` ≤ 0.7 removes one corpus false Agreed (`hiring-plan`, pushback 0.81) and nothing true.
- `agreed` adds nothing beyond the settled yes and is left at 0 (recorded, not gated).
- The three corpus false Agreed that remain are all `beforeAgreement` (called before the backing
  landed; Jev puts `agreed` and `proposal` high on them), plus one heldout answered question. Timing,
  not the "agreed with nothing" class, is now the main source of false Agreed.

Caveats: the shipped thresholds were chosen with the heldout column in view (the tuning set alone
has almost none of the failing class and would pick `proposal` ≥ 0), so the heldout numbers are no
longer clean; the next held-out set has to be written fresh. The stateful `status run` with these
thresholds, the production-shaped check, has not run yet (budget).

**Stateful status confirmation (2026-10-11, `status-frontier-1791702603870`).** 115 status, 70 settled
(30 used where a card refresh would ask) and 116 Jev requests, 0 failed closed. Cost about $0.21
(a $0.34 key delta less the shared key's background spend, sampled at $0.073 a minute for 90 s before
and after the run).

| Agreed on the status snapshots (28 gold) | Status accuracy | Agreed P | Agreed R |
| --- | --- | --- | --- |
| Settled alone | 0.931 | 0.871 (27/31) | 0.964 |
| Settled and Jev, `proposal` ≥ 0.15, `pushback` ≤ 0.7 (the first pick, as run) | 0.922 | 0.867 | 0.929 |
| Settled and Jev, `proposal` ≥ 0.12, `pushback` ≤ 0.3 (shipped, rescored) | 0.940 | 0.900 (27/30) | 0.964 |

On whole conversations the first pick did not help: it lost `reopened-decision/queue-choice`
(`proposal` 0.13) and removed no false Agreed, because the false Agreed left there are timing
(Agreed a message before the backing lands) and Waiting-on-versus-Agreed, not agreement with a
non-proposal. `pushback` ≤ 0.3 removes one of them with no recall cost, and `proposal` ≥ 0.12 keeps
`queue-choice` while still removing every heldout false Agreed (those sit at 0.02 to 0.10). The
shipped pair is the only one that clears 0.9 on the status snapshots and on the heldout set at once;
on the settled tuning set it loses one real agreement (`38-rma-one-self-commitment`, `pushback`
0.44). The status number above is a rescore of recorded answers, exact for these answers but not a
fresh paid run; the 0.12 floor sits 0.02 above the highest heldout false Agreed, a thin margin chosen
on this data, so the next held-out set must be written fresh before quoting it again.

**Blind check (2026-10-11, `settled-frontier-1791707073880`, `STRUCTURING_EVAL_SETTLED_SOURCES=blind`).** The
heldout set and Jev's questions were written by the same agent, so the heldout gain was likely
flattering. A separate agent that never saw Jev's questions or the heldout cases wrote the `blind`
set (50 cases, 22 Agreed; it did read the rules lexicon). One paid run on the blind source only,
about $0.22 (a $0.40 key delta less $0.18 a minute of background spend).

| Blind (50) | Agreed P | Agreed R |
| --- | --- | --- |
| Rules alone | 0.480 | 0.545 |
| Settled model on every example | 0.778 (21/27) | 0.955 |
| Settled as production gates it (a rules candidate first) | 0.786 (11/14) | 0.500 |
| Settled and Jev, shipped thresholds | 0.846 (11/13) | 0.500 |

Jev removes one of the three false Agreed (an opinion, `proposal` 0.03) and keeps the other two
(`proposal` 0.28 and 0.41), so it helps on realistic chat but does not reach 0.9 there; read the
heldout 0.938 as optimistic. The larger finding is recall: the rules found a candidate for only 25 of
50 examples and missed 10 of the 22 real agreements, while the settled model caught 21 of 22 when
asked. On realistic chat the candidate gate, not the model, limits Agreed recall. 13 positive calls
is a small sample.

### 2026-10-11: ask on agreement signals, and a stricter bar for the nudge and the digest

Rules `2026-10-11.1`, status resolution `production-stateful-2026-10-11.2`. The blind check showed
the candidate gate, not the model, limits Agreed recall on realistic chat, so production now asks
the settled task on an agreement signal too (`settledAsk`, `chat-structuring/status/ask.ts`):

- **Triggers.** A rules candidate asks as before (`trigger: "candidate"`). With no candidate, a new
  agreement signal in the card window asks (`trigger: "signal"`): a person's `agreement`-tagged
  message, an agreeing reaction on someone else's message, or a short affirmative reply ("ok",
  "great", at most 3 words) to someone else's message. A signal answer anchors on the earliest
  message it cites, and Jev is the second key on that proposal as on any other.
- **Guards kept.** No signal asks while an agreement stands, in a machine-held phase, before a
  newer person-set status or about a message older than `agreedAt`.
- **At most once per cooldown.** A signal asks only when it is newer than the last ask's
  `heardThroughMs`. One inside `SETTLED_SIGNAL_COOLDOWN` (5 minutes) of that ask is deferred, not
  dropped: production schedules a card refresh for the cooldown's end, which asks about it then.
  A failed or unavailable settled row doesn't count as an ask.
- **Checks.** `onlyProposer` now counts an agreeing reaction by someone else on a cited message,
  so a 👍-only agreement can pass; before, it could never be recorded.
- **Two bars.** The visible Agreed keeps the bar above. The private "Make it a decision" nudge and
  the loop digest's Agreed line also need Jev's `proposal` at least `STRONG_PROPOSAL_MIN` (0.5,
  stored as `ConversationCard.agreedProposalScore`) and the agreement to have held for
  `AGREEMENT_HOLD` (10 minutes). 0.5 is a neutral start: the first paid run put the true
  agreements with the lowest `proposal` (self-commitments and constraints) at 0.13 to 0.26, so the
  nudge may skip some real agreements; the next run should report how many.

What the paid runs record now:

- `settled run` asks the settled model on every example as before. `trace.trigger` says whether a
  fresh card refresh would have asked (`candidate`, `signal` or `null`), `trace.signals` lists the
  signal kinds, and `trace.gated` is production gating with signals. Jev is asked once per example
  production would ask about, on the anchored proposal or else the asked one (a signal's target).
  `settled rescore` adds a table of asked examples, real agreements and settled and Jev calls per
  trigger; "settled, on a candidate" is now "settled, as production asks". Old artifacts rescore
  with no trigger.
- `status run` plans a settled call at every snapshot with a rules candidate or any agreement
  signal in the window, so the stateful replay can ask wherever production would. The replay keeps
  the last ask's mark between snapshots and asks about a signal the cooldown deferred at the first
  snapshot at or after the cooldown's end (production wakes the card at that end; the replay has
  outputs only at snapshots). Jev is asked on every undisputed rules candidate there and, after an
  agreed answer at a signalled snapshot, on the proposal that answer anchors when it isn't a rules
  candidate (planned as at most one per signalled snapshot). Each row's `settled.trigger` records
  why the replay asked. A `status rescore` of an artifact from
  before this change replays signal asks with no recorded answer, so its earlier stateful numbers
  won't reproduce exactly.

Offline estimates (2026-10-11, no `--allow-paid`; the reasoning allowance makes them high, the first
paid runs cost about half their estimate):

| Run | Settled calls | Jev requests | Estimate |
| --- | --- | --- | --- |
| `settled run --pipeline=frontier` | 347 | 169 | $2.72 |
| `status run --pipeline=frontier` | 88 (plus 115 status) | 116, plus at most 88 on answer anchors | $1.63 |

| Run | Agreed P | Agreed R | Asked on a signal | Cost |
| --- | --- | --- | --- | --- |
| `settled run`, as production asks, settled and Jev (tuning) | 0.914 | 0.681 | 38 of 169 asks | about $0.65 |
| of which blind | 0.850 | 0.773 | | |
| `status run`, settled and Jev | 0.824 (28/34) | 1.000 | 9 of 38 asks | about $0.33 |
| Nudge bar (`proposal` ≥ 0.5), tuning | 0.922 | 0.628 | | rescore, free |
| Nudge bar, blind | 1.000 | 0.773 | | |

**Paid settled run (2026-10-11, `settled-frontier-1791714057727`, rules `2026-10-11.1`).** 347 settled
calls and 169 Jev requests (0 failed closed). It cost about $0.65 after subtracting the shared key's
background spend, about a quarter of the $2.72 estimate. Signal asks lifted blind recall from 0.500 to
0.773, and blind precision with Jev held at 0.850 (it was 0.846). Tuning moved from P 0.947 / R 0.574
to P 0.914 / R 0.681: the signal-triggered calls are slightly less precise. Of the 20 true agreements
asked about only through a signal, settled and Jev called 16 right. Heldout is unchanged at P 0.938 /
R 0.938. Rescoring the same run at the nudge bar (`proposal` ≥ 0.5) keeps 59 of the 94 true
agreements, against 64 at the visible bar, and lifts blind precision to 1.000 at the same recall.

**Paid status run (2026-10-11, `status-frontier-1791715200452`, after the cooldown delay).** About
$0.33. Status accuracy 0.931, Agreed P 0.824 (28 of 34) and R 1.000. Before signal asks
(`status-frontier-1791702603870`) it was P 0.900 by rescore. Against that run:
- **Fixed:** `queue-choice`, `soc2-budget` (missed agreements now caught), `checklist-ui` and `oncall-rota`.
- **New false Agreed from signal asks:** `reactions-migration` twice ("@Kai can we ship tonight?" then
  "yep", a request accepted by its addressee) and `welcome-sequence` ("happy to get those", arguably a
  real agreement the gold marks as discussing).
- **Two option-B misses that were already there:** `welcome-email @160700` and `soc2-evidence @4320000`.
  The status task said Waiting on X, but the resolved phase stayed Agreed.

The nudge bar (`proposal` ≥ 0.5) doesn't help here (P 0.813, 26 of 32), because these false Agreed
carry strong proposal scores. The stateful replay doesn't model the 10-minute hold.

**Paid confirmation after the two precision fixes (2026-10-11, `status-frontier-1791718012109`,
rules `2026-10-11.2`, resolution `production-stateful-2026-10-11.3`).** About $0.33. The fixes:
option B reads the status task's cited asks while an agreement holds, and a short yes that answers
an ask is neither a signal nor backing.
- **Settled and Jev:** Agreed P 0.933 (28/30), R 1.000. Status accuracy 0.957 (the replay said 0.966;
  `oncall-rota @88810000` flipped to Waiting on Ada, inside the usual run-to-run noise).
- **Settled alone:** P 0.903.
- **The two false Agreed left are gold disputes:** `hero-copy` ("looks great. ship it") and
  `welcome-sequence` ("happy to get those").

**Follow-up: answers aren't agreements, and option B holds (rules `2026-10-11.2`, resolution
`production-stateful-2026-10-11.3`).** No prompt or threshold change.
- **Answers aren't agreements.** A short `AFFIRMATIVE` reply whose own target is a question or
  request addressed to its author ("yep", "yes please", "on it"; `AFFIRMATIVE` now also covers yes,
  yep, yeah, yup, ya, yea and sure) is neither an agreement signal nor backing for a rules
  candidate (`askAnswerIds`, `chat-structuring/status/replies.ts`). Agreement words after the yes,
  agreeing reactions and replies from people who weren't addressed still count.
- **Option B holds when the rules miss the ask.** With an agreement standing or recorded in the
  same refresh, Waiting on came only from rule-tagged asks, so "@Ada one last look? then I'll
  schedule it" (tagged a commitment) and "@Juno what's the deadline Northvale gave" (no `?`) stayed
  Agreed though the status task said Waiting on. Its Waiting on now counts too, per person, when a
  cited message newer than the agreement addresses them and they haven't answered since.
- **`settled rescore` re-gates.** It recomputes "as production asks" with the current rules instead
  of replaying the recorded `trace.gated` (see Commands).

Rescores of the same two runs, no model calls, at the shipped thresholds:

| Run | Before | After |
| --- | --- | --- |
| `status-frontier-1791715200452`, settled and Jev | accuracy 0.931, Agreed P 0.824 (28/34), R 1.000 | accuracy 0.966, Agreed P 0.933 (28/30), R 1.000 |
| same, settled alone | P 0.800 (28/35) | P 0.903 (28/31) |
| `settled-frontier-1791714057727`, re-gated | as recorded | gate or trigger moved on 0 of 347 rows |

The four false Agreed this removes are `reactions-migration @7800` and `@52800` (Kai's "yep" and
Ada's "yes please" answer questions) and the option-B misses `welcome-email @160700` and
`soc2-evidence @4320000`. Only 2 of the 347 settled examples hold such an answer at all (both
`welcome-email @181000`, Theo's "yes!" to Mira's request), and their gate doesn't move, so Decision
fixture, corpus, heldout and blind precision and recall are unchanged. A paid `status run` confirms
the stateful number.

### 2026-10-13: assign with promise acts, the reaction rule, and the promise door

Fixtures corpus `2026-10-12.1`, contract `2026-10-12.3`, `openai/gpt-6.1-sol` at low reasoning,
`wide` window (2 s / 6 s, as every earlier frontier run), costs as the runs recorded.

| Run | Prompt | Promise acts | Acc final | ST P | Label latency p50 / p95 | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| C0 | `2026-10-13.1` | on | 0.912 | 0.804 | 3.06 s / 7.26 s | $5.47 |
| C3 | `2026-10-13.2` | on | 0.952 | 1.000 | 2.95 s / 6.82 s | $5.77 |
| C3b (same hour as C4) | `2026-10-13.2` | on | 0.944 | 1.000 | 2.80 s / 4.49 s | $5.79 |
| C4 (same hour as C3b) | `2026-10-13.2-placement` | off | 0.952 | 1.000 | 2.60 s / 4.06 s | $4.87 |
| C5 (production window 0.6 s / 2.0 s / 8) | `2026-10-13.2` | on | 0.943 | 1.000 | 2.70 s / 4.15 s | $4.26 |

- C0's small-talk precision fell because 54 bare reactions or thanks ("👍", "🙏", "ty", "nice")
  posted right after a work message were filed as small talk, against the corpus rule that files
  them with that message (266 of 279 such reactions). The prompt itself listed "thanks …
  reactions" as small talk. Prompt `2026-10-13.2` files a bare reaction with the message it
  reacts to and adds that the promise answer never changes placement; C3 is back above the 2026-10-10
  baseline (0.951, ST P 0.928). Luna arms on prompt `2026-10-13.1`: C1 (low) 0.863 / ST P 0.859
  for $0.29, C2 (none) 0.820 / 0.752 for $0.28, so assign stays on sol.
- C3b against C4 isolates the promise fields: accuracy 0.944 against 0.952 is inside run-to-run
  noise (C3 scored 0.952 with acts on), and acts cost about 0.2 s of p50, 0.4 s of p95 and $0.92 a
  run. Acts stay on (`AI_STRUCTURING_ASSIGN_PROMISE_ACTS` defaults to `true`); setting it `false`
  is the latency fallback, after which the promise lane's Jev gate and cue decide every line.
- All four runs sit about 0.8 s of p50 above the 2026-10-10 baseline (1.8 s / 2.4 s); C0 at 04:00
  and C3 at 10:00 agree, so time of day doesn't explain it. Explicit prompt caching (round 1) is the
  untested remaining difference.
- Promise eval, tuning set `2026-10-13.1` through `--door=production` (P3): precision 1.000,
  recall 0.952 (80 of 84); Jev was asked about 179 lines without a cue and sent 35, for $0.008.
  Through the cue door (P1, same day): precision 0.987, recall 0.881 (74 of 84), all seven
  never-shown misses being cue-less acceptances such as "yep" and "you'll have them by 3
  tomorrow". Held-out through the cue door (P2): precision 1.000, recall 0.881. Held-out through
  `--door=production` (P4): precision 0.930 (40 of 43), recall 0.952 (40 of 42), gate pass; Jev was
  asked about 94 lines and sent 18, for $0.004.
- C5 runs the production place window (`STRUCTURING_EVAL_FRONTIER_WINDOW=production`, now the
  default): 1,223 calls against 1,195 on the wide window, accuracy 0.943, every gate passing.

### 2026-10-22: assign prompt from the prod audit (`2026-10-22.4`), corpus `2026-10-22.2`

An audit of every frontier placement in prod circles from 2026-10-14 to 10-22 (about 1,600 place
rows and 117 person corrections, prompt `2026-10-13.2`) found four model failures. The audit
reviewed uncorrected placements too:

- the active conversation swallows a new topic (a new bug, a side explanation, a pasted note), at
  0.94 to 0.99;
- duplicates instead of returns when the topic comes back in other words or under another name;
- personal plans and banter filed as work;
- media-only messages and exclamations starting conversations.

`@Reintersect` mentions also split conversations, but that was the mention job filing before the
place pass (fixed in `circleChat/mention/file.ts`), not the prompt.

Corpus `2026-10-22.1` added two synthetic scripts that reproduce the failures (`active-drift`,
`customer-returns`). `2026-10-22.2` also moved three explicit topic changes out of their parent's
gold conversation, the way people corrected prod (`d111`, `n113`, `w111`). `2026-10-22.3` renames the people in the two new
scripts so they share no name with the settled examples, after these runs and with no other change. All runs:
`openai/gpt-6.1-sol` low, production window, promise acts on, in-repo metrics (no ML scorer
checkout).

| Run | Prompt | Corpus | Scripts | Acc final | ST P | ST R | EM-F1 | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | `2026-10-13.2` | `2026-10-22.1` | all 15 | 0.942 | 1.000 | 0.808 | 64.7 | $6.75 |
| N1 (same hour as B1) | `2026-10-22.1` | `2026-10-22.1` | all 15 | 0.938 | 1.000 | 0.839 | 69.6 | $7.58 |
| N2 | `2026-10-22.2` | `2026-10-22.2` | 5 | 0.888 | 1.000 | 0.824 | 63.2 | $2.95 |
| N3 | `2026-10-22.3` | `2026-10-22.2` | all 15 | 0.931 | 0.980 | 0.878 | 58.9 | $7.70 |
| B2 | `2026-10-13.2` | `2026-10-22.2` | all 15 | 0.946 | 1.000 | 0.822 | 66.2 | $6.74 |
| N4s | `2026-10-22.4` | `2026-10-22.2` | 8 | 0.946 | 1.000 | 0.732 | 65.9 | $4.95 |
| N4 | `2026-10-22.4` | `2026-10-22.2` | all 15 | 0.947 | 1.000 | 0.822 | 66.2 | $5.32 |

N4 reproduced N4s exactly on the 8 scripts they share, so it isn't an independent sample there.
Each row is one run, and the pooled N4 to B2 difference (+0.001) is inside the run-to-run noise of
about 0.8 points seen between C3 and C3b; the gains on the two new scripts are not.

N4 against B2, per script: `active-drift` 0.888 to 0.949, `customer-returns` 0.929 to 1.000,
`reopened-decision` 0.937 to 0.955, `same-topic-two-circles` 0.982 to 1.000;
`long-paste-and-gallery` 0.955 to 0.892 (a pasted board memo split from the board deck),
`call-mid-conversation` 0.899 to 0.881, `same-people-nearby-topics` 0.814 to 0.796, everything else
within a point. Accepted: no pooled regression, every gate passes, and the prod-shaped scripts gain
6 to 7 points.

- N1 (`2026-10-22.1`) told the model that a message about the same person or customer continues
  their conversation. That merged a customer's pricing thread into its scope thread
  (`call-mid-conversation` 0.780). Its cue words ("another thing") split a same-feature follow-up out
  of `stuck-agreed` (0.890).
- N3 (`2026-10-22.3`) filed "jokes riffing on the work being discussed" as small talk. That pulled
  single quips out of work exchanges (`correction-storm` ST P 0.762), and its "a different request
  starts a new topic" split extra asks on the same work: a secret santa for the party, SSO before a
  renewal, an alert after a decision.
- `2026-10-22.4` keeps the topic-boundary rule but says a follow-up on the same work stays (an extra
  ask, a detail, a doc or a reaction). It drops the same-customer rule, and limits small talk to a
  run of jokes that has left the work behind.
- Still missed by every prompt:
  - the all-caps pricing riff in `active-drift` (`x045` to `x048`);
  - the content-free opener "oh wait, this reminds me of a feature idea I had" (`x054`);
  - call logistics ("joining", "2 min") in `call-mid-conversation`.
- IRC, a small sample (two dev files, `irc-dev-2009-10-01_17` and `irc-dev-2016-12-19_20`, 500
  messages, same hour, `--scripts`):

  | Run | Prompt | Acc final | EM-F1 | 1-1 | VI | Shen-F | Cost |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | IB | `2026-10-13.2` | 0.834 | 61.2 | 89.2 | 95.1 | 89.8 | $4.17 |
  | IN | `2026-10-22.4` | 0.840 | 57.7 | 90.0 | 94.8 | 89.8 | $4.52 |

  The first file is identical. On the second, per-message accuracy rose (0.796 to 0.808) and EM-F1
  fell (47.8 to 40.0), so the new topic rule shows no clear regression on real chat at this size;
  the pooled EM-F1 still clears the 47.5 gate. A full IRC dev run (about $25 a prompt) was skipped
  for cost.
- Total spend for the round: $51.

### 2026-10-22: Agreed on the production settled replay (settled `2026-10-22.3`, Jev `PROPOSAL_MIN` 0.3)

`pnpm evals structuring replay settled` on 267 logged production settled calls from 61
conversations, with hand labels: 62 agreed (from 16 conversations); 36 of the positives and 68 of
the 205 negatives are marked hard. Route `openai/gpt-6.1-sol` low, Jev `jev-1.13.0` with questions
`2026-10-11.1`. Every run below answered all 267 rows (the prompt cache key fix removed the 33 HTTP
400s of the earlier runs). Only aggregate numbers are kept here; the inputs and labels hold
production chat and stay out of Git.

Anchoring, the rule that turns a settled yes into a proposal to record:

- **asked** (before): the asked proposal when the answer cites it, else the newest eligible cited
  candidate, else the asked proposal when the answer cites only its backing; for a rules
  candidate, nothing otherwise.
- **asked, then cited** (R1): the same, then the signal rule (the earliest cited message, built into
  a candidate with the cited replies as backing).
- **cited** (R2 to R5): the signal rule for every answer.
- **shipped** (R6): the asked proposal when cited, else the newest eligible cited candidate, else
  the signal rule. It drops the backing-only fallback and keeps a cited asked proposal ahead of
  earlier cited context; it differs from "cited" on 2 or 3 rows a run.

| Run | Anchoring | Settled prompt | Jev A/P/U | Model P / R | Anchored P / R | Recorded P / R | Recorded, non-hard P / R | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| earlier | asked | `2026-10-10.1` | 0/.12/.30 | 0.217 / 0.452 | 0.118 / 0.097 | 0.231 / 0.097 | 0.231 / 0.115 | $0.96 |
| earlier | asked | `2026-10-22.1` | 0/.12/.30 | 0.440 / 0.597 | 0.389 / 0.226 | 0.500 / 0.081 | 0.750 / 0.115 | $1.05 |
| R1 | asked, then cited | `2026-10-22.1` | 0/.12/.30 | 0.495 / 0.855 | 0.478 / 0.516 | 0.654 / 0.274 | 0.900 / 0.346 | $1.24 |
| R2 | cited, no dispute check | `2026-10-22.1` | 0/.12/.30 | 0.495 / 0.887 | 0.450 / 0.726 | 0.422 / 0.435 | 0.760 / 0.731 | $1.24 |
| R2, offline | cited | `2026-10-22.1` | 0/.12/.30 | 0.495 / 0.887 | 0.471 / 0.516 | 0.444 / 0.258 | 0.889 / 0.308 | none |
| R3 | cited | `2026-10-22.2` | 0/.12/.30 | 0.500 / 0.677 | 0.408 / 0.323 | 0.457 / 0.258 | 0.889 / 0.308 | $1.26 |
| R4 | cited | `2026-10-22.3` | 0/.12/.30 | 0.495 / 0.839 | 0.446 / 0.468 | 0.441 / 0.242 | 1.000 / 0.308 | $1.25 |
| R5 | cited | `2026-10-22.3` | 0/.30/.30 | 0.505 / 0.855 | 0.469 / 0.484 | 0.455 / 0.242 | 1.000 / 0.308 | $1.25 |
| R6 | shipped | `2026-10-22.3` | 0/.30/.30 | 0.500 / 0.855 | 0.492 / 0.516 | 0.484 / 0.242 | 1.000 / 0.346 | $1.26 |

Jev adds about $0.005 a run. R2 ran without the rules' dispute check to collect Jev answers on every
anchor; its offline row applies the check to the same answers. Runs 4 to 6 also carry an
uncommitted status machine change from another session that keeps a machine-set Quiet card out of
Agreed, which loses one true row a run between `jev` and `recorded`.

Findings:

- **Anchoring dropped and misplaced agreements.** In the earlier `2026-10-22.1` run anchoring
  dropped 23 of the model's 37 true yeses. Of those, 11 cited a proposal the rules don't tag (a
  question-phrased suggestion, an agreement without lexicon words); an answer to a rules candidate
  never fell back to the cited proposal as a signal answer does. Another 22 rows were anchored on
  the asked proposal although the answer's earliest cited message was a different one, mostly
  through the backing-only fallback, so Jev judged a message the model never meant: 9 true rows of
  one conversation got Jev answers of about 0.07 / 0.2 / 0.9 for that reason.
- **R1's precision isn't real.** With asked-then-cited anchoring a Jev sweep reaches all-rows P
  0.929 at R 0.210 (`AGREED_MIN` 0.4, `PUSHBACK_MAX` 0.15), only because misplaced anchors showed
  Jev the wrong message in a 10-row brainstorm conversation the labels call no agreement. Shown the
  message the model cited, Jev scores those rows like true agreements (0.9 / 0.86 / 0.07).
- **Jev can't reach precision 0.9 on all rows.** Pooled over R2 (offline) to R6 (1,335 row-runs, 310
  positive):

  | Jev A/P/U | All rows TP/FP P / R | Non-hard TP/FP P / R | Cited evidence in the labeller's view, P |
  | --- | --- | --- | --- |
  | no Jev | 135/165 0.450 / 0.435 | 46/52 0.469 / 0.354 | 0.544 |
  | 0/.12/.30 (before) | 78/92 0.459 / 0.252 | 41/2 0.953 / 0.315 | 0.464 |
  | **0/.30/.30 (shipped)** | 77/90 0.461 / 0.248 | 41/0 1.000 / 0.315 | 0.461 |
  | 0/.30/.35 | 83/91 0.477 / 0.268 | 43/0 1.000 / 0.331 | 0.477 |
  | 0/.30/.40 | 90/98 0.479 / 0.290 | 46/2 0.958 / 0.354 | 0.484 |
  | 0/.12/.40 | 91/100 0.476 / 0.294 | 46/4 0.920 / 0.354 | 0.487 |
  | 0/.50/.30 | 70/90 0.438 / 0.226 | 41/0 1.000 / 0.315 | 0.438 |
  | .50/.30/.30 | 77/84 0.478 / 0.248 | 41/0 1.000 / 0.315 | 0.478 |
  | .60/.50/.20 | 44/67 0.396 / 0.142 | 21/0 1.000 / 0.162 | 0.396 |
  | .80/.50/.10 | 33/55 0.375 / 0.106 | 11/0 1.000 / 0.085 | 0.375 |

  No grid point (A 0 to 0.8, P 0 to 0.8, U 0.05 to 1) reaches all-rows P 0.9; the best is about
  0.51. On non-hard rows the best recall at P of at least 0.9 is 0.354 at 0/.30/.40 (P 0.958, and
  0.900 in two runs). `PROPOSAL_MIN` 0.3 removes the only non-hard false rows Jev let through at
  0.12 (a no-proposal row it scored 0.18 to 0.25) and costs one true hard row whose shipped anchor
  scores 0.14 to 0.15. `PUSHBACK_MAX` stays 0.3: above it, true and false non-hard rows come from
  two conversations (true rows up to 0.37, a false one at 0.40), too thin to move the bar on.
- **Where all-rows precision goes.** Two conversations hold 30 of the 68 hard negatives, and in R6
  13 of the 16 recorded false rows come from one product-vision brainstorm that the model, Jev and
  the earlier prompt all read as an agreement. The other three are single rows: a hedged
  acceptance, vendor payment logistics and a customer taking on a task.
- **Non-hard recall is capped by the rules, not the model.** The model finds all 26 non-hard
  agreements in every run; anchoring keeps 9 or 10. The rules' dispute check blocks 12 (any later
  `disagreement` in the window, including a bare no that answers an unrelated question), and an
  acceptance the lexicon tags as a fresh explicit proposal trips `openProposalAfter` on 4. Four more hard rows sit under an earlier recorded agreement's `agreedAt` watermark.
- **The ruler.** The labels were written from a rendering of the newest 16 messages of each
  window, while production and the replay show the model up to 40 (`CARD_MESSAGE_WINDOW`); 141 rows
  had longer windows. In R1 all 16 non-hard false yeses cited only messages outside that view, and
  some label notes say as much. The same agreement is labelled true while it's in
  view and false once it scrolls out. A gate that drops an agreement whose newest cited message has
  16 or more later messages gives non-hard P 1.000 with no Jev at all (pooled 46/0, R 0.354), but 16
  is the render size, so it isn't shipped.
- **Prompt.** `2026-10-22.2` widened the pushback rule to anyone who questions or hedges later: it
  cut false yeses in the target conversation from about 14 to 7 but lost 11 true hard rows (later
  refinements read as hedging) and left model precision at 0.500, so it was rolled back.
  `2026-10-22.3` only adds the accepter later saying they aren't sure or haven't decided: the
  target conversation went from about 14 false yeses to 10, non-hard recall stayed at 1.0, and the
  model's P and R moved within run-to-run spread (R1 and R2 differ by 2 true and 2 false rows).
  Kept. "No proposal in view" was not prompted for: the non-hard rows of that class are the window
  artifact above.

Spend for the round: $7.53 over six paid runs.

### 2026-10-22: Agreed decided by code from named proposals (settled `2026-10-22.5`, contract `2026-10-22.2`)

The settled task no longer answers one `agreed` boolean. It lists up to three proposals, each with
its message, a `kind` (plan, choice, priority, defer, way_of_working, principle, logistics,
task_request, status_update, answer, opinion, joke), `commits`, `acceptanceIds`, `objectionIds`
and a statement, and the settled prompt now shows reactions like the status prompt. Code decides
(`agreedProposals`): a committing kind with `commits`, an acceptance after it from a person other
than the proposer (not Reintersect, an app or an unknown reactor), or with `REACTION_ACCEPTANCE` an
agreeing reaction from someone else, and no objection after the last acceptance. Anchoring takes
the newest passing proposal that is unrecorded and could move the card; the rules' dispute check
and "an explicit proposal after it" no longer block it, and a recorded chat agreement now stands
until pushback on that proposal. Jev is no longer asked (see below).

The ruler is the relabelled replay set (`relabels-settled.jsonl`, 267 rows, 74 marked hard, every
row classed). `replay settled` now scores events as well as rows: an event is a recorded proposal
per post with repeated asks merged. It reports everything on all rows and without the hard rows,
for two gates from one answer (message acceptances only, or agreeing reactions too); G4 and G5
below were run when the replay also scored each gate with and without the Jev check of the time.
The event scorer reproduces the scratch scorers exactly. `--answers=<rows.jsonl>` reuses an earlier
run's answers (only missing rows are asked) and `--concurrency` lowers the call rate. Route `openai/gpt-6.1-sol` low, Jev `jev-1.13.0`, questions
`2026-10-11.1`; every row answered.

**The ruler was corrected after these runs.** The first relabelling marked rows not Agreed when
"the thread moved on" after an earlier agreement nobody objected to. Under the owner's rule an old
agreement stands unless that proposal is objected to, so every row with such a note was flipped to
agreed (class `revived`, 18 rows), and one row gained an alternate agreement: the corrected set has
69 agreed rows forming 24 agreements. The matcher was fixed at the same time: a recorded proposal
matches a labelled agreement in the same post when its proposal is the labelled proposal or one of
its acceptances, or one of its own acceptances is. That credits the model naming the question that
led to an agreement as the proposal. Prompt `2026-10-22.5` was tuned on this same set, so these
numbers are not held out.

Events on the corrected ruler (right / predicted, P; recalled / gold, R), agreeing reactions
counted as acceptance:

| Run | Jev | Events, all rows | Events, non-hard | Rows, all P / R | Rows, non-hard P / R | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| R6 rescored (settled `2026-10-22.3`) | yes | 7/11 0.636; 8/24 0.333 | 5/9 0.556; 6/16 0.375 | | | none |
| G4, settled `2026-10-22.4` | yes | 12/17 0.706; 12/24 0.500 | 8/12 0.667; 8/16 0.500 | 32/41 0.780 / 0.464 | 12/21 0.571 / 0.500 | $1.99 |
| G4 | no | 19/25 0.760; 18/24 0.750 | 14/19 0.737; 14/16 0.875 | 57/78 0.731 / 0.826 | 23/33 0.697 / 0.958 | same run |
| G5, settled `2026-10-22.5` | yes | 12/13 0.923; 12/24 0.500 | 8/9 0.889; 8/16 0.500 | 31/32 0.969 / 0.449 | 12/13 0.923 / 0.500 | $2.12 |
| **G5, shipped (no Jev)** | no | **19/21 0.905; 19/24 0.792** | **14/15 0.933; 14/16 0.875** | 58/70 0.829 / 0.841 | 23/24 0.958 / 0.958 | same run |

Re-gating G5's answers with the shipped code through the replay CLI (`--answers`, no calls) gives
the same shipped row: events 19/21 and 19/24, rows 58/70 (P 0.829, R 0.841). With message
acceptances only, G5 without Jev is 18/20 (P 0.900, R 0.750). Fed the labels themselves
as a perfect answer, the code path records 18 of 20 agreements of the first ruler with no false one:
a card holds one agreement at a time, and one agreement's only acceptance is a heart, which isn't an
agreeing reaction.

- **The brainstorm conversation is fixed.** Its 13 `principle` rows record nothing in G4 or G5, and
  its real plan ("lets 1. ... 2. ...", "yes") is recalled.
- **Prompt `2026-10-22.5`** narrows acceptance (passing a proposal on, remarking that it's happening
  or joking about it isn't accepting it) and widens logistics (arranging a payment, when to contact
  someone outside the team) and opinion (a view of where the project stands, a call to drop an
  argument). One run each, so read the gain over `2026-10-22.4` with run-to-run spread in mind.
- **The two false events left (G5, shipped)**: a "for now only small refinements" working rule
  acknowledged with "get you" in a revived conversation (2 rows), and an accepted design choice in a
  conversation labelled `logistics`. **The five misses**: the newer of two agreements in a revived
  window (a card holds one), an agreement whose only acceptance is a heart, one where the model
  anchored a newer view of where the project stands, a revived launch plan, and one model judgement.
- **Jev left the Agreed gate.** On the corrected ruler it takes event precision from 0.905 to 0.923
  for recall falling from 19 to 12 of 24 (non-hard: precision 0.933 to 0.889, recall 14 to 8 of 16).
  Its `pushback` question drops real agreements that had debate before the yes. The owner decided
  "every Agreed that holds": a chat agreement is now written with `agreedProposalScore` 1, so the
  nudge and the digest line follow every chat Agreed that holds for 10 minutes with no pushback on
  that proposal. The replay reports `recorded` without Jev.

**Synthetic `settled run --pipeline=frontier`** (prompt `2026-10-22.5`, rules `2026-10-22.2`,
corpus `2026-10-22.5`): settled on any example P 0.915, R 0.902 over 347 examples (132 agreed);
Decision fixtures P 1.000 R 0.912, corpus P 0.676 R 0.885, heldout P 1.000 R 0.875, blind P 1.000
R 0.909. As production now asks (no Jev): tuning P 0.868 R 0.702, heldout P 1.000 R 0.875, blind
P 1.000 R 0.727; with the Jev check of the time, tuning P 0.859 R 0.649 and the rest unchanged. The last recorded synthetic run (2026-10-11, `settled-frontier-1791714057727`,
settled prompt `2026-10-10.1`, rules `2026-10-11.1`) had tuning P 0.914 R 0.681, heldout P 0.938
R 0.938 and blind P 0.850 R 0.773 for settled and Jev. The corpus drop is `beforeAgreement`: 11 of its
26 snapshots read Agreed (10 as production asks). The eval starts every example on a fresh card,
and the four checked hold an earlier real agreement in the window that the multi-proposal answer
now reports, which production would already have recorded.
The run doesn't record its cost; the estimate was $3.89 and earlier runs cost a quarter to half of
their estimate.

Spend for the round: about $4.4 on replays (G1 to G3 hit the low balance and answered 14 rows for
$0.10; G4 $1.99 new; G5 $2.12; Jev about $0.02) plus the synthetic run.

### 2026-10-22: promise extraction from the prod promise audit (promise `2026-10-22.3`, set `2026-10-22.2`)

An audit of all 58 promises stored in production from 2026-10-14 to 10-22 kept 31, dropped 18 and
marked 9 vague. The drops were where someone is or will be, sign-offs, sarcasm and jokes, venting,
musing, an idea on a call and small things done on the spot; the vague ones left who or what to
context. Some kept promises should also have closed: the person they were made to did it
themselves or said to leave it, or the owner handed the work to Reintersect at once. Changes:

- Promise prompt `2026-10-12.2` to `2026-10-22.3`: a promise is work a teammate would want tracked
  until it's done; an explicit list of what isn't (with positive routing for "on it", a frustrated
  line that still takes on a fix, and "I'll let you know when X ships"); text names the people,
  thing and deliverable from context, and a promise whose window names neither is left out; a
  same-message hand-off to Reintersect is not a promise; a later hand-off, "did it myself" and
  "leave it" close it; a change must be about the same promise. `.1` and `.2` were intermediate.
- Check prompt `2026-10-22.1` (the `closed` verdict covers a hand-off to Reintersect, "did it
  myself" and "leave it") and assign prompt `2026-10-22.5` (`PROMISE_INSTRUCTIONS` uses the same
  definition). Neither was measured: there is no check eval, and an assign run costs about $5.
- Tuning set `2026-10-22.2`: 31 new examples (248 in all), and a `names` label scored as "text
  names" (found promises whose text contains every listed word).
- `pnpm evals structuring promise replay`, re-running the 300 logged production `promise` calls
  of 2026-10-14 to 10-22 against the 58 audited rows (57 scored; one stands on a line no logged
  call read).

All runs: `openai/gpt-6-luna` at low reasoning, contract `2026-10-12.3`, cut-off 0.70, cue door.

Tuning (P, R and F1 over 90 labelled promises):

| Run | Prompt | Set | P | R | F1 | FP | Text names | Closures (owner, release) | False closures | Lost to repair | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T0 | `2026-10-12.2` | `2026-10-22.1` | 0.895 | 0.856 | 0.875 | 9 | 4 of 5 | 18 of 23 (5, 13) | 0 | 3 | $0.06 |
| T1 | `2026-10-12.2` | `2026-10-22.2` | 0.919 | 0.878 | 0.898 | 7 | 5 of 6 | 18 of 23 (5, 13) | 0 | 3 | $0.04 |
| T2 | `2026-10-22.3` | `2026-10-22.2` | 0.988 | 0.889 | 0.936 | 1 | 6 of 6 | 20 of 23 (6, 14) | 0 | 1 | $0.08 |
| T3 | `2026-10-22.3` | `2026-10-22.2` | 1.000 | 0.856 | 0.922 | 0 | 5 of 5 | 20 of 23 (6, 14) | 0 | 4 | $0.02 |

All false positives in T0 and T1 are on the new examples. T2 and T3 also get 32 of 42 labelled
changes right with none the wrong way (T1: 29). The one remaining false positive is a venting line
("rip autosave out of the editor"). Recall moves mostly with answers lost to the repair pass:
synthetic ids carry a slash and the model sometimes answers `m1` or `[id]`. Production ids never
did that in the replays below (5 repairs in 2,100 calls, none for ids, no answer lost).

Held-out (42 labelled promises, one run of T2's configuration, $0.03): precision 1.000 (34 of 34),
recall 0.810, F1 0.895, invented due 0 of 7, false closures 0, 13 of 18 changes right: gate PASS.
The last cue-door held-out run (P2, prompt `2026-10-12.2`, 2026-10-13) had precision 1.000 and
recall 0.881. Of the 8 misses, 4 are never shown by the prefilter, 2 lost their answer to the id
repair and 2 are the model leaving out an errand to unlock a room, which the new "where someone is
going" exclusion reaches too far into. The `PROMISE_DUE_NEEDS_YOU` pass (0.930 and 0.952) was through
`--door=production`, which was not rerun.

Production replay, labelled promises held (kept or rewritten on their own line) per run, two runs
an arm. Parity with the logged answers is 220 to 225 of 300 calls in every run, so about a quarter
of calls settle differently on a plain rerun, and the drop row moves from 11 to 6 between two
runs of the unchanged prompt:

| Arm | Keep held (of 30) | Drop held (of 18) | Vague held (of 9), rewritten | New promises on unlabelled lines | Closed later | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| Before (`2026-10-12.2`) | 23, 21 | 11, 6 | 7 and 7, 1 and 1 | 21, 19 | 0, 0 | $0.10, $0.05 |
| `2026-10-22.2` | 20, 22 | 6, 3 | 4 and 5, 4 and 2 | 25, 23 | 0, 0 | $0.12, $0.03 |
| After (`2026-10-22.3`) | 24, 21 | 5, 6 | 6 and 5, 6 and 4 | 25, 19 | 1, 0 | $0.08, $0.07 |

- Drops held across the two runs of each arm, before and after: logistics 3 and 0, garbage 2
  and 0, sign-off 1 and 0, joke 1 and 1, idea 1 and 1, musing 1 and 2, trivial 5 and 5, released
  1 and 2, sarcasm and noise 0 throughout. The venting row is held in no after run; it stays
  only on the earlier line its promise was first made on.
- Keeps: the revision the audit found on an unrelated later message no longer happens (the
  promise stays on its first line in every after run), and the same-message hand-off to
  Reintersect is not stored, as asked. One keep held in both before runs is lost in all four runs
  of `.2` and `.3`; its id is in the artifacts.
- Vague: held fewer times because a promise whose window doesn't name the thing (two had no
  context at all) is now left out; most held ones are rewritten to name it.
- Closed later is 0 or 1 in every run: the one closure the replay can measure is an owner line
  with no context, and the extractor doesn't catch it. The check prompt change is meant to, and is
  unmeasured.
- Every call is replayed on its own logged input, so later calls are still offered promises the
  new prompt no longer makes.

Spend for the round: $0.97 over 15 paid runs (7 replays, 7 tuning runs, 1 held-out).

Set `2026-10-22.3` gives every example message a production-like id (24 characters, hashed from
the case and line; `<call id>:<seq>` for call turns) in place of `<case>/m1`. One run each on
prompt `2026-10-22.3`:

| Run | Set | P | R | F1 | Repairs | Lost to repair | False closures | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Tuning | `2026-10-22.3` | 0.988 | 0.889 | 0.936 | 2 of 208 calls | 0 | 0 | $0.07 |
| Held-out | `2026-10-22.3` | 0.974 | 0.881 | 0.925 | 3 of 93 calls | 1 | 0 | $0.03 |

Repairs fell from 21 to 27 a tuning run to 2, and none of the remaining ones is about an id.
Held-out recall is back to the 0.881 of the last cue-door run (P2): the earlier 0.810 was mostly
answers lost to ids. The gate passes; the one held-out false positive is an `intention` line.

Check replay (`promise check-replay`, 131 logged `promise_check` reads from 2026-10-14 to 10-22,
prompt `2026-10-12.1`, `openai/gpt-6.1-sol` at medium reasoning, labelled 79 stands, 41
not_a_promise, 6 closed and 5 done, 49 of them hard). The logged answers, settled with today's
cut-offs, are the model-free baseline:

| Rows | With the labelled verdict | Closures caught (of closed and done) | Closed recall | Done recall | not_a_promise P / R | False closures | False moves |
| --- | --- | --- | --- | --- | --- | --- | --- |
| All 131 | 83 | 3 of 11 | 0 of 6 | 3 of 5 | 2 of 2 / 2 of 41 | 0 | 1 |
| Not hard (82) | 56 | 2 of 5 | 0 of 3 | 2 of 2 | 2 of 2 / 2 of 25 | 0 | 0 |

Of the 41 labelled not_a_promise, the raw logged answers say stands for 37, not_a_promise for 3
and done for 1. One of the 3 is at confidence 0.88, under the 0.90 cut-off, so it settles as
stands.

Replayed, two runs per arm, every read answered (no repairs, no failures). The logged answers are
the `2026-10-12.1` sample. `2026-10-22.1` adds the hand-off, "did it myself" and "leave it" to
`closed`; `2026-10-22.2` also widens `not_a_promise` (kind `noise`) to the extraction exclusions:

| Arm | Rows | Labelled verdict | Closures caught (of 11 / 5) | Closed recall | Done recall | not_a_promise P / R | False closures | False moves | Parity with logged | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `2026-10-22.1` a | all / not hard | 85 / 56 | 5 / 2 | 1 of 6 / 0 of 3 | 4 of 5 / 2 of 2 | 2 of 2, 2 of 41 / 2 of 2, 2 of 25 | 0 / 0 | 1 / 0 | 127 of 131 | $0.90 |
| `2026-10-22.1` b | all / not hard | 85 / 56 | 5 / 2 | 1 of 6 / 0 of 3 | 4 of 5 / 2 of 2 | 2 of 2, 2 of 41 / 2 of 2, 2 of 25 | 0 / 0 | 1 / 0 | 129 of 131 | $0.11 |
| `2026-10-22.2` a | all / not hard | 99 / 70 | 5 / 2 | 1 of 6 / 0 of 3 | 4 of 5 / 2 of 2 | 16 of 16, 16 of 41 / 16 of 16, 16 of 25 | 0 / 0 | 1 / 0 | 115 of 131 | $1.06 |
| `2026-10-22.2` b | all / not hard | 97 / 69 | 4 / 2 | 0 of 6 / 0 of 3 | 4 of 5 / 2 of 2 | 15 of 15, 15 of 41 / 15 of 15, 15 of 25 | 0 / 0 | 1 / 0 | 117 of 131 | $0.12 |

- `2026-10-22.1` against the logged answers: one more closed (1 of 6) and one more done (4 of 5),
  all on hard rows; nothing else moves.
- `2026-10-22.2` is kept: it takes not_a_promise recall from 2 to 15 or 16 of 41 (15 or 16 of 25
  on rows not marked hard) at precision 1.000, with no false closure. The bar was no false closure
  and not_a_promise precision of at least 0.9 on rows not marked hard.
- Still missed: 5 or 6 of the 6 closed, all labelled not_a_promise rows the read leaves standing (24
  to 25), and one stands row read as moved in every arm, logged included.
- The second run of each arm cost about a tenth of the first: OpenRouter cached the prompts.
  Earlier attempts while the org was out of credit answered 36, 11 and 9 reads ($0.39 in all) and
  are not counted.

### Promise prompt 2026-10-22.4 (2026-10-22)

- Two rules, both about who a promise is between:
  - the person who asked for the work is a counterpart, even when someone else spoke in between;
  - a release has to be about that promise.
- Why the first rule: on the prod check replay, every non-hard missed closure was a promise stored
  with the wrong counterpart. The asker's "nvm I'll do it" was then ignored, because only a
  counterpart can release.
- Why the second rule: one held-out run on the counterpart change alone released a promise on a
  "never mind" about something else.
- Cue door, set 2026-10-22.3, `openai/gpt-6-luna` low, two runs each:

  | Set | Run | P | R | False closures | Releases |
  |---|---|---|---|---|---|
  | Held-out | a | 1.000 | 0.857 (36/42) | 0 | 7/9 |
  | Held-out | b | 1.000 | 0.857 (36/42) | 0 | 7/9 |
  | Tuning | a | 1.000 | 0.900 (81/90) | 0 | 14/17 |
  | Tuning | b | 1.000 | 0.889 (80/90) | 0 | 14/17 |

- Held-out gate: PASS both runs.
- Paid spend: $0.13 for the four runs, plus $0.10 for the counterpart-only runs.
- Not measured: the prod check replay, because counterparts are fixed at extraction, so the stored
  rows it replays don't change. Watch prod releases after deploy.

### Promise prompt 2026-10-23.1, wider context and the standalone read (2026-10-23)

- Why: prod promise text like "Add the status" or "Email him". 90 of 153 logged circle chat
  targets had no context at all, because the circle lane only loads messages after its cursor;
  DMs had 3 messages.
- Changes:
  - each target carries up to 12 earlier messages from its own conversation (contract
    `2026-10-23.1`, `PROMISE_CONTEXT_MAX`); the circle lane looks back past its cursor per
    conversation;
  - the extractor never guesses a name, and a bare catch-all "the" word counts like a pronoun;
  - a second call reads only the promise texts and drops a line whose person or thing is a stand-in
    (`promises/standalone.ts`, `openai/gpt-6.1-sol` low).
- Prod replay: the 300 logged `promise` calls from 2026-10-13 to 2026-10-22, rebuilt read-only
  from prod with up to 12 earlier same-conversation messages per target (calls keep their 3
  logged turns). Labels: 30 keep, 18 drop, 9 vague. Two runs each:

  | Run | Keep survives | Vague now named | Vague dropped | Drop still dropped | New lines |
  |---|---|---|---|---|---|
  | Prompt `2026-10-22.3`, logged context | 25, 22 | 6, 5 | 3, 4 | 12, 11 | 25, 19 |
  | `2026-10-23.1`, guard on `gpt-6-luna` | 22, 19 | 4, 3 | 5, 6 | 13, 15 | 25, 37 |
  | `2026-10-23.1`, guard on `gpt-6.1-sol` | 28, 23 | 5, 7 | 4, 2 | 10, 11 | 40, 32 |

  "Add the status" and "Email him" came back in no `2026-10-23.1` run.
- Guard calibration, one line per call, 54 extractor texts on keep lines and the 9 prod vague texts,
  three runs: `gpt-6-luna` low dropped 3 to 8 good lines a run; `gpt-6.1-sol` low dropped 1 of 162
  and caught 8 of 9 every run (it passes "Improve the single-player experience"); medium was worse
  than low. On the luna guard the replay lost 6 to 7 keep lines a run, on the sol guard none.
- Wrong names, judged by `openai/gpt-5.6-sol` low against the widened context, DMs and circle chat
  only: 5 and 2 on `2026-10-22.3` (68 and 58 promises), 5 and 3 on `2026-10-23.1` (89 and 95). The
  standalone read can't catch a wrong name, only a missing one.
- Synthetic set `2026-10-22.3`, cue door, two runs each: held-out P 1.000 both, R 0.857 and 0.810
  (36 and 34 of 42), 0 false closures, gate PASS both; tuning P 1.000, R 0.867 and 0.856. The guard
  dropped 0 to 4 short synthetic lines a run ("Write the postmortem", "Read the contract").
- New prod lines (no label, prod never extracted them): 42 distinct lines across the two sol-guard
  runs. `openai/gpt-5.6-sol` low, reading the widened chat against the extractor's definition,
  judged 38 real and 4 not: a group call (three phrasings on adjacent lines), a "can fix" with no
  commitment, and a run handed to Reintersect. The judge is not calibrated against human labels.
- Not measured: calls with a wider transcript window (the replay kept their 3 logged turns).
- Paid spend: about $0.50 for the four replays, $0.85 for guard calibration, $1.15 for the two
  judges, $0.46 for the synthetic runs.

### Request close prompt 2026-10-23.1, a request done by the person it asked (2026-10-23)

- Why: a one-line request to a named person, answered by that person saying it was done, stayed
  Discussing. The status task never ran on the reply (the gate only asked on questions, requests
  and work cues), and the Done check needed the asker's close. A rule on the act tagger matched 9
  prod settles and only this one was a real close, so the model judges and code checks the shape.
- Changes:
  - the state lane also asks when a person in the card's stored `waitingOn` writes
    (`waitedOnReplies`, only on a window that holds the whole conversation); when that is the only
    cue, `resolveCardStatus` keeps the answer only when it is a Done the check reads as shape (c)
    closing on one of those replies (`closesFulfilledRequest`, on the `shape` that `chatWork` now
    tags on each Done) and drops any other, logged as `overridden`, so the rules' result stands;
  - Done shape (c) in `chat-structuring/status/chatWork.ts`: a `request` that opened the
    conversation, asked of X (`asksPerson`), and X's reply responding to it closes it with no
    acknowledgement, unless the reply only agrees or acknowledges without saying it's finished; a
    later question, proposal or request reopens it;
  - request close prompt `2026-10-23.1` (`requestClosePromptParts`,
    `STRUCTURING_REQUEST_CLOSE_PROMPT_VERSION`): the third way to Done (the asker doesn't need to
    thank them first), a reply that only answers, agrees, asks back, promises or starts is not
    done, and its own repair strings. Only runs the waited-on reply alone asked for get it; every
    other status run keeps status prompt `2026-10-22.2`, its repair strings and a check that
    doesn't count shape (c) (`statusViolations` without `closesRequest`). Until the split below it
    was the status prompt for every run, and a line telling the model the card's status predates
    the newest messages was tried and dropped after the A/B below.
- Prod replay: the 76 Waiting to Discussing changes on prod since 2026-10-12, minus 2 set by a
  person, 11 Connect mirror twins and 4 whose messages were moved away: 59 settles. Each is the
  status task at the settle as production would run it: messages up to and including the reply
  (last 40), state Waiting on the replier, the production builder, schema, checks with one repair
  and `resolveCardStatus`, through `replay status` on `openai/gpt-6-luna` low. The export is
  read-only and lossy: text cut at 200 characters, no reply links, reactions, attachments or
  events, mentions rebuilt from the export's spacing around names. Labels: the one real close
  must close; the 8 conversations the act rule would have closed (17 settles) must not.

  | Run | Prompt and check | Must close | Must-not-close Done | Other Done | Done the check refused | Cost |
  |---|---|---|---|---|---|---|
  | B | `2026-10-22.2`, HEAD | Discussing | 0 | 1 | 0 | $0.016 |
  | T0 | first wording, request anywhere | Discussing (model: still Waiting on the person asked) | 0 | 2 | 0 | $0.017 |
  | I1a, I1b | iteration 1, request anywhere | Done, Done | 0, 0 | 2, 2 | 1, 1 | $0.036 |
  | P1, P2 | opening request, with the status line and the thanks sentence | Done, Done | 0, 0 | 2, 1 | 0, 1 | $0.037 |
  | V1a, V1b | `2026-10-23.1` (P without the status line) | Done, Done | 0, 0 | 1, 1 | 1, 2 | $0.037 |
  | V2a, V2b | P without the thanks sentence | Done, Done | 0, 0 | 2, 2 | 1, 1 | $0.036 |

  The model never proposed Done on any of the 17 must-not-close settles in any run. The other
  Dones go through the older shapes: a finished statement thanked by the person who asked (Done in
  every run but V1b, where the check refused it) and a question to the room answered and
  acknowledged by the asker (Done in T0, I1a, I1b, P1, V1b, V2a and V2b, not in B, P2 or V1a).
  The refused one in every run but B, T0 and P1 is a status chat the model called done with no
  finished statement. The cue fires on all 59 settles; the old gate fired on 10. Beyond
  Done, asking the model at every settle leaves 1 to 3 of the 59 Waiting (a request handed back to
  its addressee after a clarifying question) and 1 Doing where prod went to Discussing.
- Synthetic `status run --pipeline=frontier` (139 snapshots, corpus `2026-10-22.5`, settled
  `2026-10-22.5`), one run each:

  | Run | Status accuracy | Done P | Done R | Done that gold isn't |
  |---|---|---|---|---|
  | HEAD (`2026-10-22.2`) | 0.906 | 1.000 (22/22) | 1.000 | none |
  | Iteration 1, request anywhere | 0.885 | 0.846 (22/26) | 1.000 | `hero-copy` 415 s and 665 s, `pilot-pricing` 8110 s, `board-deck` 10830 s |
  | Iteration 1 answers rescored under the opening-request check | 0.892 | 0.957 (22/23) | 1.000 | `board-deck` 10830 s |
  | P, opening request, with the status line and the thanks sentence | 0.899 | 0.957 (22/23) | 1.000 | `board-deck` 10830 s |
  | V1, `2026-10-23.1` (P without the status line) | 0.906 | 1.000 (22/22) | 1.000 | none |
  | V2, P without the thanks sentence | 0.899 | 0.957 (22/23) | 1.000 | `board-deck` 10830 s |

  A request made inside a bigger conversation ("@Noor put it on the calendar", "done") closed it
  under iteration 1, which is why shape (c) and the prompt now need the request to open the
  conversation. `board-deck` 10830 s passes the older asker-close shape: a request to double check
  a number, answered, "perfect, thanks", then a plan to send v2 that gold calls Agreed. HEAD and
  V1 answered agreed; every run with the status line answered done. V1 and V2 both close the real
  prod case in both replays, so neither sentence alone is needed for it, and the status line is
  what pushed the model to Done on `board-deck`. `2026-10-23.1` is V1, the only variant with the
  real close in both replays, no must-not-close Done, frontier Done P back to 1.000 and status
  accuracy not below P. One run each on the frontier and two on the replay, so the
  question-to-the-room Done (1 of 2 V1 replays) is still a coin flip. `validate` and the offline
  `status run` are unchanged.
- Paid spend: $0.18 provider cost for the ten replays and about $5.65 estimated for the five
  frontier runs (mostly settled calls this change doesn't touch). The estimate runs high: org
  usage, shared with prod, moved $1.00 over the A/B round of two frontier runs and four replays.
- Narrowing the cue (after review: asking the model at every settle made 1 to 3 settles Waiting,
  1 Doing and a question to the room Done). Two fresh replays (N1, N2) on `2026-10-23.1`, the
  narrowed acceptance applied through `resolveCardStatus` to each recorded answer in
  post-processing (the replay exercises the filter, not the `state.ts` wiring). A row counts as
  the waited-on reply alone when the old gate wouldn't fire with every message before the reply
  heard; the export has no reactions and production's heard mark may be older, so a few more rows
  may have an older cue in production. The reference is what production does today: the rules'
  result for the 49 waited-on-reply-only rows, `baseline-head` for the 10 with an older cue.

  | Run | Finals | Answers dropped | Differs from the reference |
  |---|---|---|---|
  | V1a, V1b rescored | 51 Discussing, 5 Waiting, 2 Done, 1 Doing | 3, 3 | The real close Done; V1b also the question to the room Done and "just did" not Done |
  | N1 | 50 Discussing, 4 Waiting, 3 Done, 2 Doing | 1 | The real close Done, the question to the room Done, a "fixing" message Doing |
  | N2 | 50 Discussing, 4 Waiting, 3 Done, 2 Doing | 3 | Same as N1 |

  Every waited-on-reply-only row matches the rules' result except the real close, which is Done
  in all four. Against raw `baseline-head` the three Waitings it had on waited-on-reply-only rows
  now read Discussing, as production does today. The remaining differences are on rows with an
  older cue, so the narrowing can't reach them: the status prompt shared by every run moves them.
  Three calls each on the HEAD prompt (`2026-10-22.2`) against `2026-10-23.1` for those two rows:
  the question to the room 0 of 3 Done against 2 of 3, the "fixing" message 0 of 3 Doing against
  2 of 3. Holding them at today's behaviour needs the shape (c) prompt text only on
  waited-on-reply-only runs, which the split below does.
- Paid spend for the narrowing: $0.04 for the two replays and under $0.01 for the 12 attribution
  calls.
- Split prompt. Each replay row carries the path it took (since the review fixes below, the
  logged `closingReplyIds`), and `replay status` sends it through that path: the 10 rows with an
  older cue on status prompt `2026-10-22.2` (byte for byte the HEAD prompt on all 59 inputs) and
  its check, the 49 waited-on-reply-only rows on the request close prompt, its check and the
  filter. Two fresh replays, S1 and S2:

  | Run | Finals | Differs from the reference |
  |---|---|---|
  | S1 | 50 Discussing, 5 Waiting, 3 Done, 1 Doing | The real close Done; the question to the room Done |
  | S2 | 51 Discussing, 5 Waiting, 2 Done, 1 Doing | The real close Done |

  Every waited-on-reply-only row equals the rules' result except the real close, Done in both
  runs. Every older-cue row equals `baseline-head` except the question to the room in S1. Three
  more runs of that row on `2026-10-22.2` gave Done, Done, Discussing, so the HEAD prompt closes it
  too: across every HEAD-prompt reading today it was Done 3 times in 9, which is existing noise,
  not this change. The "fixing" message stayed Waiting in both runs on `2026-10-22.2`. Spend: $0.04
  for the two replays and under $0.01 for the three single-row runs.
- Review fixes. The accepted closing has to end on one of the replies that asked the status task
  (unheard, from someone waited on, logged as `closingReplyIds`), so an older fulfilled pair never
  closes a later ask; a later request reopens a fulfilled request; a reply that only agrees or
  acknowledges ("yes!") is never one unless it says it's finished; the cue needs a window that holds
  the whole conversation (no more messages than the 40-message window reads, and at least the
  card's `messageCount`); `doneEvidence`, which the evals use, ignores fulfilled closings; and a
  dropped answer logs as `overridden`. In the replay, the 6 waited-on-reply-only settles whose
  window is truncated carry no reply ids, which drops any answer, as production would never ask
  the model there. Two fresh replays, R1 and R2:

  | Run | Finals | Differs from the reference |
  |---|---|---|
  | R1 | 50 Discussing, 5 Waiting, 3 Done, 1 Doing | The real close Done; the question to the room Done |
  | R2 | 50 Discussing, 4 Waiting, 3 Done, 2 Doing | The real close Done; the question to the room Done; the "fixing" message Doing |

  Every waited-on-reply-only row equals the rules' result except the real close, Done in both
  runs. The two older-cue differences are on the HEAD prompt: the question to the room is now Done
  in 5 of 11 HEAD-prompt readings today, and the "fixing" message Doing in 1 of 10 (three more
  single-row runs on `2026-10-22.2` all stayed Waiting), so both are existing noise. Spend: $0.04
  for the two replays and under $0.01 for the three single-row runs.

### Line prompt 2026-10-23.1, a line worth showing (2026-10-23)

The `line` task now also returns `show` (contract `2026-10-23.2`), and people see a line only when
`show` is true and the conversation is engaged. The gate measured the flag against a judge before
anything was wired.

- Corpus: the latest applied primary `line` row per conversation from the prod `CardTaskLog`, last
  10 days, every one still the card's current line (241 rows, prod prompt `2026-10-12.1` on
  `openai/gpt-6-luna:floor`). A fixed hash order took 170: the 11 lines from the brief's examples
  plus 159 others. By messages: 49 with 1, 30 with 2, 46 with 3 to 5, 45 with 6 or more. The inputs
  are the logged ones (card, messages, events, people) with the run's own time and the team's
  active circle statuses. Rows and outputs stay in `.claude/experiments/line-worth/`.
- Candidate: the new prompt through `runCardTask` (production validation, one repair, the
  restated-title leniency) on the eval route `openai/gpt-6-luna` at low reasoning, two runs.
- Judge: `openai/gpt-5.6-sol`, low, one call per row with the title, the status chip text, the
  last three messages and the old and new lines in a hashed A/B order. It marks for each line
  whether it adds anything beyond the title and the status, and which line a teammate should
  rather see. Rubric revision 3 marks the 4 good examples adding and the 7 filler, title and status
  examples not, 11 of 11. Revision 2 was 11 of 11 too but marked lines whose only content is that
  something is missing ("no workaround is stated") as adding; revision 3 adds that rule and that
  naming only who asked or shared something adds nothing.
- On the old lines the judge marks 65.3% and 67.5% as adding something (two judge runs; they
  disagree on 14 of 169).

| | Run 1 | Run 2 |
| --- | --- | --- |
| `show` agrees with the judge on the new line | 88.8% (170) | 91.7% (169) |
| New lines the judge marks adding that `show` hides | 3 of 142 (2.1%) | 3 of 146 (2.1%) |
| Old lines the judge marks adding whose conversation `show` hides | 3 of 111 (2.7%) | 2 of 114 (1.8%) |
| New lines the judge marks not adding that `show` hides | 12 of 28 | 12 of 23 |
| Lines marked to show | 91.2% | 91.1% |
| Pairwise, new better / old better / same | 97 / 30 / 43 | 90 / 34 / 45 |
| Engaged only (118, 117): agreement, good lines hidden | 94.1%, 2 of 110 | 93.2%, 3 of 111 |
| Repaired | 37 | 36 |

Acceptance was at least 85% agreement and at most 1 in 20 good lines hidden; both runs pass when
the agreement is read against the judge's mark on the line the flag ships with. Read against the
judge's mark on the old line instead, agreement is 70.6% and 74.0%, mostly because the new prompt
rewrites old filler into a line that does say something. The flag flips on 10 of 170 between runs.
One-message conversations are the weak spot (agreement 77.6% and 85.7%), and the flag leans to
showing: about half the new lines the judge calls empty are still shown, so engagement does most of
the hiding for FYIs.

The first candidate (`candidate-1`, one run) passed agreement at 88.2% but hid 8 of 142 good new
lines (5.6%) and was repaired 64 times, mostly for restating the title. `2026-10-23.1` asks for a
short, plain line that refers to the title in a word or two, says what a waiting conversation's
person has to answer, never calls finished work underway, and says what the latest message adds
when nothing else stands. Paid spend: $3.98 provider cost ($3.80 judge, $0.18 candidate), checked
against $36 of OpenRouter credit before the first call.

### 2026-10-24: outside waits in the status task (status `2026-10-24.2`, request close `2026-10-24.3`)

The voice branch (#2434) teaches the status task about people outside the workspace: a card with open
outside waits lists them as `x1`, `x2`, ... and the answer gains `relayed` (`StatusAnswerSchema`). The
first merge put the outside-wait rule into every status and request close prompt. It now appears only
when the card has open outside waits, so a card without them gets the same prompt text as
`2026-10-22.2` / `2026-10-23.1`, plus the required `relayed` field in the answer schema (answered
empty). The frontier eval now asks with `StatusAnswerSchema` like production: the contract's
`StatusOutputSchema` keeps `relayed` optional, and OpenRouter's strict structured output rejects
optional fields with a 400.

Synthetic `status run --pipeline=frontier` (139 snapshots, corpus `2026-10-22.5`, settled `2026-10-22.5`), one run each:

| Run | Status accuracy | Done P | Done R | Done that gold isn't | Waiting on P / R |
|---|---|---|---|---|---|
| Rule in every prompt | 0.892 | 0.957 (22/23) | 1.000 | `board-deck` 10830 s | 1.000 / 0.962 |
| Rule only with outside waits (shipped) | 0.899 | 0.957 (22/23) | 1.000 | `board-deck` 10830 s | 1.000 / 0.962 |

`board-deck` 10830 s answered Done with prompt text identical to V1, so it is the coin flip noted
above rather than the new rule. Both runs sit inside the 0.885 to 0.906 spread of the 2026-10-23
runs; the agreed anchor stayed 21/21. Promise held-out on the same branch (promise `2026-10-22.3`):
P 1.000 (36/36), R 0.857, F1 0.923, 13 of 18 changes right, 0 false closures, gate PASS, $0.08.
`validate`, offline `status run`, `settled run`, `cards run` and the offline cascade `assign run`
are unchanged by construction: their only touched code is unreachable without outside waits. Paid
spend: about $2.30, checked against $24.54 of OpenRouter credit.
