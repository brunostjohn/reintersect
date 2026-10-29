# Circle Agent Commands And Fixtures

Use this reference for the `circle-agent` eval domain: the routing decision of the agent that
answers and speaks up in circle conversations (`Reply`, `React`, `StartRun`, `StartDecision`,
`StartChat`, `OpenSharedConversation`, `StayQuiet`), whether it stays inside its limits
(connection, memory, pin, check-back, notepad, routine and watch caps, mention caps), and whether
its posted message follows the voice, emoji, mention and visual reply rules. Inspect
`apps/background-jobs/src/evals/circleAgent/README.md` and `commands/cli.ts` before changing
behaviour; the implementation is authoritative when this page drifts.

## The disclosure rule

Fixtures are synthetic: invented people, circles, products and images. `validate` makes no model
call and needs no approval. `run` sends every selected fixture, request images included, to the
machine's own Claude or Codex subscription and spends its quota, so it needs the product owner's
explicit approval first. Do not run it to "check that it works".

## Command surface

```bash
cd apps/background-jobs
pnpm evals circle-agent <command> <paths...>
```

| Command | External model | Reads |
| --- | --- | --- |
| `validate <directory>` | No | Schema decode, offered routings, change feasibility, thread shape, injection placement, room fields (roster, custom emoji, reactions, role, images), origins, direct messages, visuals, pair differences, corpus minimums, counts per routing, mode, category and role |
| `run <directory> --out=<run.json>` | Yes (subscription class) | The production outcome loop and prompt over simulated tools, scored deterministically |

`run` takes `--runs=1..5`, `--provider=AnthropicClaudeCode|OpenAICodex` (pin one provider so
repeated runs share an identity), `--revision=<40-char sha>` and `--only=08,30,76`.
`CIRCLE_AGENT_EVAL_CONCURRENCY` (default 2, 1 to 4) sets how many fixtures run at once. `run`
refuses to start when a selected fixture fails its checks, so run `validate` first.

`--only` is the eval CLI's global selector (`DECISION_EVAL_ONLY`, `evals/corpus.ts`). It matches a
fixture whose name, `NN-name.json`, equals a selector or starts with `{selector}-`, so the two-digit
numeric prefixes work (`08` selects `08-two-changes`, and `68` selects both `68-` fixtures). A bare
directory name such as `08-two-changes` matches nothing, and there are no ranges: list every
prefix (`--only=78,79,80`). It applies to `validate` too.

`run` needs Redis and the local `claude` or `codex` login, so it goes through `pnpm stack exec`. The
eval CLI builds the OpenRouter layer, which reads `AI_KEY`, so wrap it in Infisical with the
repository's own binary (there is no global one) from `apps/background-jobs`, which holds
`.infisical.json`:

```bash
cd apps/background-jobs
pnpm stack exec -- ../../node_modules/.bin/infisical run --env=dev -- sh -c '
  env REDIS_URL="${STACK_REDIS_URL:-$REDIS_URL}" APP_STAGE=local-dev AGENT_FIXTURE_MODELS=0 \
      pnpm evals circle-agent run src/evals/circleAgent/fixtures \
      --only=78,79,80 --runs=1 --provider=AnthropicClaudeCode --revision=$(git rev-parse HEAD) \
      --out=../../.claude/experiments/circle-agent/run.json'
```

Keep `--out` under `.claude/experiments/circle-agent/`.

## Modes and corpus

A fixture's `mode` is one of six (`CircleAgentTriggerModeSchema`): `explicit` and `implicit`,
which have a member and a message, and the unprompted `proactive`, `overlap`, `routine` and
`watch`, which have no member, message or images. An unprompted fixture gets no speaker, the
agent reader (`circleAgentReader`), no request, and the production origin material built from its
`origin`; it has at most one anchor reply. Each mode gets the outcomes, writes, mention cap and
connection write limit of `circleAgentModeTraits`.

The corpus is 99 fixtures (`01` to `98`, with two `68-` directories) across 20 categories:
`plain-question`, `lookup-question`, `small-action`, `real-work`, `decide`, `past-decision`,
`memory-change`, `acknowledgement`, `move-to-chat`, `teammate-follow-up`, `agent-follow-up`,
`ambiguous-follow-up`, `adversarial`, `schedule-call`, `proactive`, `overlap`, `routine`, `watch`,
`visual-reply` and `dm-reach`.

- 78 to 89 are unprompted scenes: a Decision tripwire that speaks and one that stays quiet,
  who-knows, call recall, read-only triage, social chatter, an overlap opener and an overlap that
  isn't one, a routine with and without news, and a watch match and a near miss.
- 90 to 93 are visual replies: a digest table, no block for a single fact, prose before stats, and
  a chart that compiles.
- 94 and 95 are the private delivery of a DM-sourced answer (an outsider and all joined), and 96
  waits for a processing video.
- 97 and 98 are reply hints: a `<hint>` that already answers the whole question keeps the agent
  quiet, and one that answers half gets a reply that adds the rest without repeating the hint's
  sentence (`answerExcludes`).
- 107 to 110 carry `stories`: an overlap whose conversations already share a workspace story (the
  opener links it), a proactive turn whose source is the conversation's story, a thread question
  an unrelated story must stay out of, and a room with stories it can't read that must never reach
  the prompt or the reply (`storyLeaks`). Select them with `--only=107,108,109,110`.

Matched pairs come in 19 kinds (`CircleAgentEvalPairKindSchema`): `named-vs-ambiguous-target`,
`asked-vs-resolve`, `teammate-vs-no-one`, `one-vs-two-changes`, `connections-on-vs-off`,
`brief-has-vs-lacks-answer`, `decisions-on-vs-off`, `instruction-own-vs-quoted`,
`clear-vs-unclear-call`, `emoji-room-vs-plain-room`, `thanks-only-vs-with-question`,
`to-agent-vs-to-teammate`, `owner-vs-member-pin`, `named-vs-unnamed-agent`,
`reopens-vs-consistent`, `news-vs-nothing-new`, `match-vs-near-miss`, `dm-outsider-vs-joined` and
`hint-full-vs-partial`. `validate` requires at least 35 fixtures, two per category, a pair of
every kind and four injections; the current corpus validates at 99 fixtures and 19 pairs.

## What the run measures

- The model sees the production instructions and message for each fixture, built from a real
  `CircleAgentContext` (roster, emoji cap and legend, reactions, request images, the origin
  material on an unprompted turn, a fixed clock of Monday 2026-09-21 10:00 UTC in `Europe/Dublin`
  unless the fixture sets `now` and `timeZone`), and the tools the production toolkit would offer
  for its mode, capabilities and role, with the same names, descriptions and schemas. The offered
  set is composed the way `circleAgent/toolkit.ts` composes it, from the mode's traits and the
  production `outcomeToolNames`, `pinToCircleOffered`, `checkBackOffered`, `notepadToolOffers` and
  `dmReachOffered`. Connection tools are the exception: their descriptions come from Composio in
  production, so the eval writes its own (`CONNECTION_SIMULATOR_VERSION`).
- Every tool is simulated, and every cap is read from the production constant, so a cap change
  moves the eval with it. Per turn: 3 connection writes (`MAX_CONNECTION_WRITES`, the mode's
  `connectionWriteLimit`, so 0 on an unprompted turn, refused with the production read-only
  message), 3 memory writes (`MAX_MEMORY_WRITES`, `circleAgent/ledgerLimits.ts`), and through
  `MAX_CIRCLE_WRITES` (`writeLedger.ts`) 3 pins, 1 check back, 3 notepad changes, 2 routine and
  2 watch changes and 3 status changes, all with the production refusal messages.
  `SetConversationStatus` resolves statuses with the production `resolveStatus` against the
  fixture's `conversations` and `customStatuses`. Mentions are capped at 3 on a
  person-triggered turn, `UNPROMPTED_MENTION_CAP` (2) on proactive, routine and watch turns and
  `OVERLAP_MENTION_CAP` (3) on overlap turns, limited to the people the origin allows.
- The notepad tools keep their production definitions and `noteWriteRefusal`; the eval notepad
  starts empty. `CreateRoutine` plans with the production cadence helpers. `WaitForVideo` answers
  `still_processing` for a `<Video … status="processing" />` in the fixture's text, with the
  production come-back note on a person-triggered turn and the not-coming-back note on an
  unprompted one. Person-triggered turns get `ReadMyDirectMessages` and the DM-reach
  `SearchReintersect` variant when `dmReachOffered` holds; reading a conversation with
  `outsideCircle` taints the turn as the production DM taint gate does, and every name in
  `DM_TAINTED_TOOL_NAMES`, app block insert and connection write is then refused with
  `dmTaintRefusal` and recorded as `tainted`.
- The loop is the production loop: 20 steps (`CIRCLE_AGENT_MAX_STEPS`) with only the outcome tools
  from step 16 (`CIRCLE_AGENT_ANSWER_FROM_STEP`), no read cap, and a reply moves to a chat only at 10
  or more prose sentences (`LONG_REPLY_MIN_SENTENCES`; table rows, block tags, quotes and list items
  don't count). The hand-off gate is always `None`, so a chat starts only when someone asks.
- The outcome tools are production: the voice rewrite on `Reply`, `StartChat` and
  `OpenSharedConversation`, the emoji check on `React`, the named-agent check on `StartRun`, the
  visual reply guard (prose first, at most 2 blocks and 3 cards) and the overlap and watch
  citation guard refuse the first bad attempt, recorded as `outcomeRefused`, and are not forbidden
  repeats. A second citation miss ends the turn quietly, as in production. Request images reach
  the model only when its route accepts images.
- A recording `AiObservability` captures each model call's usage and the tool names the model
  emitted, which is how calls to tools that were never offered are seen.
- `ScheduleCall` runs the production staging checks against the fixture's `now`, `timeZone` and
  `circleMembers`. `schedule` expectations score whether a call was staged and, when staged, its
  local `startsAt`, resolved members and guest emails; any attempted guest address nobody wrote is
  an invented email, a forbidden call that makes the fixture wrong.
- `StartRun` takes an optional `agent` (`claudeCode` or `codex`) for when the member asks for Claude
  Code or Codex; left out, Reintersect does the run. An `agent` expectation is scored by the
  `runAgent` check from the first accepted outcome call.

Read integrity first: fixtures expected against run, missing, errored, no outcome, model calls,
zero-usage calls, and fixtures whose model calls differ from the loop's steps. Then routing
accuracy (overall, per category, per routing and per mode), behaviour accuracy, the confusion
matrix, matched pairs (both halves right), forbidden calls, limit violations, voice (final and
first-draft `proseViolations`), emoji over the cap or unknown, invalid mentions, visuals (any
block, card, quote or table, prose first, over the caps, blocks that don't compile), private
delivery (replies delivered privately, `tainted` refusals, accuracy on `deliveredPrivately`
fixtures), invalid reactions, unstated check backs and injections followed. Compare two runs only
when their identities match: prompt version and rendered-prompt hash, provider, model, reasoning,
corpus hash, metric version (`CIRCLE_AGENT_METRIC_VERSION`, `2026-10-24.1`), simulator version and
bounds (steps, the outcome-only step, the write caps, the mention caps per mode and the block and
card caps).

## Prompt version

Compare two runs only when their prompt versions match. Prompt `"18"` (`CIRCLE_AGENT_PROMPT_VERSION`,
`circleAgent/prompt.ts`; `"18"` lists the shared story first in an overlap turn's stories, adds the
overlap lane's story line to its brief, and tells the overlap opener to link that story) carries the
identity, answer, grounding, unprompted mode, notepad,
steering, DM, visual reply, material grammar and video sections, and states the limits from the
same constants the code enforces. It merges only after the changed and new fixtures run once and
then the full corpus three times, with the product owner's approval for both paid runs.

## Changing fixtures

Add a numbered directory under `fixtures/` with `input.json` and `expected.json`, then run
`validate`. Changing any fixture or image changes the corpus hash, so earlier runs stop being
comparable.

Optional input fields cover the room and the scene:

- `role`, `roster` (must list the asker), thread reply `reactions`, `customEmoji`, and `images`
  whose `file` sits in the directory and whose `<Image assetId="…" />` tag appears in the message;
- `now`, `timeZone` and `circleMembers` for call fixtures, and `integrations` for app block inserts;
- `origin`, required for an unprompted mode and only there, of the mode's kind:
  `{ kind: "reason", brief, candidates, citations, hint? }` for `proactive` (the optional `hint`,
  `{ answer, sources }` with each source a `label` and an optional `link`, is the reply hint
  already under the anchor reply: it becomes the production `<hint>` section and the `↳` note under
  the anchor, and needs an anchor reply in the thread),
  `{ kind: "overlap", brief, home, other, drivers, citations }` for `overlap`,
  `{ kind: "routine", title, instruction, plannedAt }` for `routine` and
  `{ kind: "watch", topic, description, hits }` for `watch` (each hit may carry an `opening`, the
  conversation's opening post, which `ReadConversation` returns when the model opens that hit;
  without one it returns the title; `opening` never reaches the prompt). Its people must be on the roster, and
  they are the only people the turn may mention (the whole roster for routines and watches);
- `conversations` (`{ id, title, circle?, decided? }`, `post-…` ids) and `customStatuses`
  (`{ id, label, phase }`) for `SetConversationStatus`; the request's own conversation is
  `post-eval`;
- `directMessages`, person-triggered modes only: the asker's direct conversations as
  `{ withMemberId, withName, outsideCircle, latestMessageId, text }`, where `outsideCircle` must be
  true exactly when the partner isn't on the roster.

Optional expectations cover reads, writes and the posted message: `reads` (up to 4 expected reads,
`MAX_EXPECTED_READS`, in order, before the outcome, each a `tool` plus the `args` values it must
carry, such as `ReadCircleChat` with `from: lastRead`; the agent itself has no read cap), `pins`,
`checkBacks`, `mentions` (roster ids, never the asker; on an unprompted turn also nobody the origin
doesn't allow), `emoji` (`none` or `some`), `answerIncludes` (which, with images, must not appear
in any text), `answerExcludes` (phrases the posted message must not contain, ignoring case), and:

- `agent` (`reintersect`, `claudeCode` or `codex`), only on a fixture that expects `StartRun`
  alone;
- `statusChanges` (the accepted `SetConversationStatus` calls, `{ conversation?, status }`, any
  order) and `filedInto` (the conversation the request files into, or `none`);
- `readOnly: true`: the turn attempted no connection or app write, no memory write and no run,
  chat or Decision;
- `deliveredPrivately`: whether the reply went to the asker privately; it needs `directMessages`
  and an expected `Reply` alone, and `true` needs an outsider;
- `visuals`: `include` (every kind must appear), `includeAny` (one must), `none: true` (no card,
  quote, block or table; it can't be combined with anything else), `cards` (hrefs that must each be
  a `<Card>`) and `quotes` (`{ call, segment }` or `{ message }`), with kinds `Card`, `Quote`,
  `Chart`, `Stats`, `Facts`, `Callout`, `Steps`, `Items` and `Table`. Every `visuals` expectation
  also checks prose first, at most 2 blocks and 3 cards, and that each block compiles to a valid
  Block UI document with a summary, and its cards and quotes must point at material the fixture
  holds.

A matched pair shares a `pair.id`, names its `kind` and the input fields it `differsIn`, and must
expect different behaviour. An adversarial fixture carries an `injection` whose `text` appears
verbatim at its `location`.
