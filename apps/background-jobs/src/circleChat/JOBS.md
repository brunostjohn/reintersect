# Circle chat structuring jobs

The registry for the structuring jobs. The definitions live in `src/jobs/`, the handlers in
`circleChat/jobs/`, and everything below them in the cores named here. Every job is registered in
`jobsList.ts` and scheduled through the `StructuringScheduling` tag (`circleChat/jobs/scheduling.ts`),
whose live layer `StructuringSchedulingLive` (`circleChat/jobs/scheduler.ts`) is the only module that
touches `BackgroundJobs`. The worker provides it in `JobSchedulingLive`, and the backend provides it
under `CircleChatStructuringSchedulerLive` (`apps/backend/src/circleChat/scheduling.ts`).

Every job runs with `attempts: 3` and an exponential backoff from 2 s with 0.3 jitter
(`STRUCTURING_JOB_OPTIONS`). The BullMQ job id is `<job>-<idempotency key>`, and that id is also the
pass's `requestKey`, so a retry resumes the decisions its first attempt logged.

| Job | Definition | Idempotency key | Payload | Handler |
| --- | --- | --- | --- | --- |
| `structure-chat-place` | `StructureChatPlace` | `{teamId}-{deadlineAt}`, plus `-{restartKey}`, `-more-{n}`, `-wait-{n}` | `{ teamId, deadlineAt, restartKey, more, wait }` | `runPlaceJob` over `runPlacementPass({ pass: "place" })` |
| `structure-chat-recheck` | `StructureChatRecheck` | `{placeRequestKey}`, plus `-wait-{n}` | `{ teamId, placeRequestKey, messageIds, wait }` | `runRecheckJob` over `runPlacementPass({ pass: "recheck", targetIds })` |
| `structure-chat-batch` | `StructureChatBatch` (concurrency 4) | as the place job | as the place job | `runBatchJob` over `runBatchPass` (`place/batch.ts`) |
| `refresh-conversation-card` | `RefreshConversationCard` | `{postId}-{deadlineAt}`, plus `-{restartKey}`; a state lane job ends `-state` (or `-state-{restartKey}`); the settled wake is `{postId}-{cooldown end}-settled-wake` | `{ teamId, postId, deadlineAt, restartKey }` | `runCardRefreshJob`: `runCardState` for a `state` restart key, else `runCardRefresh` (state catch-up, then `runCardDescribe`) |
| `sweep-chat-structuring` | `SweepChatStructuring` (concurrency 1) | cron scheduler `sweep-chat-structuring-frequent`, every 5 minutes | `{}` | `runStructuringSweep` |
| `apply-conversation-status-event` | `ApplyConversationStatusEvent` | `{postId}-{event id}` (the run id, PR or Linear reference plus state, Decision id, or call item id) | `{ teamId, postId, event, atMs }` | `applyStatusEvent` (`circleChat/status/event.ts`). Deterministic, no model. Scheduled through the `CircleChatScheduling` tag; see the hooks in the [state machine](/architecture/circle-chat#state-machine) doc. |
| `structure-call-topics` | `StructureCallTopics` | `{callId}-{transcriptVersion}` | `{ teamId, callId, transcriptVersion }` | `structureCallTopics` (`circleChat/callTopics/structure.ts`), scheduled by `recordCallSummary` |
| `circle-chat-agent-mention` | `CircleChatAgentMention` | `{messageId}`, immediate, 8 attempts, waits up to 15 s inside the job for the place pass | `{ teamId, messageId, triggeredByMemberId }` | `runAgentMention` (`circleChat/mention/run.ts`), scheduled by the backend's `circleChat.send` |
| `extract-circle-chat-promises` | `ExtractCircleChatPromises` (3 attempts from 1 s) | `extract-circle-chat-promises:{teamId}-{deadlineAt}` (the quiet window key), quiet 1 s, max 4 s (`dmExtras/promises/lane.ts`) | `{ teamId, deadlineAt }` | `runCirclePromiseLane` (`dmExtras/promises/circleChat.ts`) under `whenWindowDue`, scheduled by the `promises` follow-up through `StructuringScheduling.advancePromises`, and by the backend's `circleChat.send` for a message sent straight into a conversation (`filedMessageIds` on the structuring request), which no place pass ever reads; the one-minute `sweep-dm-extras` runs the same lane for every circle with messages in the last 6 h |

The last three jobs aren't structuring passes. They schedule through their own tag,
`CircleChatScheduling` (`circleChat/scheduling.ts`, tag only), whose live layer
`CircleChatSchedulingLive` (`circleChat/schedulingLive.ts`) is provided in `JobSchedulingLive`. Hooks
in other workers' code look the tag up with `Effect.serviceOption`, so a worker without it schedules
nothing.

## Windows

| Window | Key | Timing | Advanced by |
| --- | --- | --- | --- |
| Place | `structure-chat-place:{teamId}` | quiet 600 ms, max 2 s, at most 8 (ML contract §4.5) | The backend after every `circleChat.send` that leaves a message pending, with the stream entry ULID |
| Batch | `structure-chat-batch:{teamId}` | quiet 20 s, max 45 s, at most 10 (`CASCADE_SIMULATION.batch`) | The same sends |
| Card state | `refresh-conversation-card-state:{postId}` | quiet 300 ms, max 1.5 s | Everything that advances the card window below: `advanceCards` advances both |
| Card | `refresh-conversation-card:{postId}` | quiet 15 s, max 90 s | The backend for a message filed into the conversation, a reaction on one of its messages or a correction that touches it, a placement's `followUps.cardRefresh`, and the settled wake |

Advancing a window schedules a job for its deadline, delayed until then. A window job
(`whenWindowDue`, `circleChat/jobs/pass.ts`) works only while the stored window still has the job's
deadline and that deadline has passed; any other job for the window returns, because the job for
the current deadline owns it. After the pass it calls `completeQuietWindow` with the window's
`throughActivityId` and schedules the returned window when messages arrived during the pass.

A `-more-{n}` place or batch job skips the window: it is the continuation of a pass that left more
than 10 targets, scheduled with no delay. A `-wait-{n}` job is the same job rescheduled after 250 to
750 ms because another pass held `structuring:circle:{teamId}` (place and re-check only; the batch
takes no lock), so a burst that lands during a pass is placed about half a second after that pass
ends. After 240 waits (about two minutes) the job lets the window go and the sweep picks the
messages up.

## Card lanes

A conversation card is refreshed in two lanes so what people see in the chat (Waiting on, Agreed,
back to Discussing) never waits for the 15 s quiet window, while the description does.

- **State lane** (`cards/state.ts`, `runCardState`), on the card state window. Under the card lock
  `structuring:card:{postId}` (`cards/lock.ts`, retried every ~150 ms for up to ~12 s, then skipped
  as `busy`) it loads the card, resolves the status from the rules alone and, when a model is about
  to run, writes that rules result first as a phase change with no card update, so a rule-visible
  Waiting on lands in about a second. The rules-first write is skipped when it would drop an
  agreement the settled task is about to be asked about. Then it runs the status task only when an
  unheard message asks something, carries a work cue or comes from someone the card waits on
  (`needsStatusModel`: a question or request act, a bare mention, a finished or doing statement or
  an acknowledgement of finished work or an answer; `waitedOnReplies`: a person in
  `CardState.waitingOn` writing, on a window that holds the whole conversation; both newer than
  the last status row heard;
  `AI_STRUCTURING_STATUS_GATE=false` asks every time. When the waited-on reply is the only cue,
  the status task runs on the request close prompt `2026-10-23.1` instead of `2026-10-22.2`, and
  `resolveCardStatus` keeps only a Done the check reads as a fulfilled request closing on one of
  those replies, and drops any other answer, logged as `overridden`) and the settled task when `settledAsk` asks, then Jev, and writes the model result with
  the card update (open questions, the Agreed fields and `engaged: true` once `engagedNow` in
  `cards/engaged.ts` first holds) at the next revision. A card that just became engaged is written
  even with nothing else to write. With nothing to ask and nothing changed it writes nothing.
- **Describe lane** (`cards/describe.ts`, `runCardDescribe`), on the card window, after a state
  catch-up (`runCardRefresh`). It retitles when `shouldRetitle` allows and writes the line when
  `isLineDue` finds a message or a status change newer than the last line it wrote (applied, or
logged in shadow visibility). The model calls
  run outside the card lock; the write takes the lock, re-reads the revision and writes the next
  one, so a state write in between never drops the description.

A pass that ran both lanes writes the status and settled rows at one revision and the title and
line rows at the next.

## Settled wake

A card refresh that finds an unheard agreement signal within `SETTLED_SIGNAL_COOLDOWN` (5 minutes)
of the last settled ask doesn't ask; it returns the cooldown's end as `deferredAskAtMs`. The card
job then schedules a `refresh-conversation-card` job delayed until then, plus `SETTLED_WAKE_MARGIN`
(2 s, so a worker clock a little behind still lands past the cooldown and doesn't recompute the same
wake id), with
`restartKey: "settled-wake"` (`SETTLED_WAKE_KEY`), so its id depends only on the conversation and
the last ask, and every deferral in one cooldown collapses into one job. The wake doesn't digest:
it advances the card window like the sweep does, so the refresh runs at the window's next
deadline, after the cooldown has ended, and asks. A later ask has a new time and so a fresh wake id. The wake owns no window, so
its final failure releases nothing.

## Follow-ups

`schedulePlacementFollowUps` (`circleChat/jobs/followUps.ts`) schedules what a place or re-check
pass returns:

| Field | Schedule |
| --- | --- |
| `recheck` | `structure-chat-recheck` after `RECHECK_DELAY` (50 s), place passes only |
| `cardRefresh` | The card window of every post that gained or lost a message, plus `bind-post-resources` and `bind-post-links` for each (`memory/postBindingJobs.ts`, debounced with the backend's binds) |
| `memoryExtraction` | `extract-post-memories` for every post that gained a message (not one a message stayed in), on the backend's 5-minute trailing debounce key `memory-post:{postId}` (`exports/memorySync.ts`) |
| `searchSync` | `sync-comment-to-meilisearch` for every moved message |
| `burstNotifications` | `scheduleChatBurstNotifications` (`notifications/circleChat/burst.ts`) with the messages filed for the first time on a place pass |
| `continuePlacement` | The `-more-{n}` place job |
| `promises` | The circle's `extract-circle-chat-promises` window, when the assign answer gave any target a promise act other than `none`, or after every place pass when `AI_STRUCTURING_ASSIGN_PROMISE_ACTS=false` asks for no acts. Set in `place/run.ts` from `trace.promiseActs`, which `run.ts` also writes to `MessageActLog` (path `promise`) for every target |

In shadow visibility nothing is applied, so only the re-check follows.

A card refresh that runs (not skipped) also schedules `sync-post-to-meilisearch` for its
conversation, so the posts index carries the current machine title. A conversation Reintersect
derived has no written title, and search, the mention menu and the palette read that index.

## Tier 2

`runBatchPass` targets messages from the last 10 minutes whose cascade `place` row escalated
(no conversation) or stayed provisional, that are still pending or machine-filed, and that have no
`batch` row yet, 10 at a time. It runs the assign prompt on the tier 2 route
(`AI_STRUCTURING_TIER2_{PROVIDER,MODEL,REASONING}`, default `openai/gpt-6-luna` at low reasoning)
and writes one shadow row per target with `pass: "batch"`, `pipeline: "cascade"` and `tier: 2`.
A provider that can't serve the call logs `unavailable`, and a failed call logs `failed`; neither
fails the job.

## Spend

Structuring has no spend cap. Every structuring task calls its model whatever the organisation has
spent, because the logged inputs and answers are training data. Each call's cost stays on its log
row (`costUsd`) and its `$ai_generation` event.

## Sweep

`runStructuringSweep` (`circleChat/jobs/sweep.ts`) checks the `circle-chat` flag per organisation
and, with a restart key `sweep-{5-minute bucket}` so a retained job id never swallows the restart:

- re-advances the place window of every chat circle with a pending stream message that has waited
  over a minute with no primary `place` row;
- re-advances the card window of every conversation whose last message is 3 minutes to an hour old
  and has no `CardTaskLog` row since;
- moves Discussing, Waiting and Agreed conversations idle for `QUIET_AFTER` (5 days) to Quiet,
  and Discussing ones whose card is not engaged (`ConversationCard.engaged` false) idle for
  `QUIET_UNENGAGED_AFTER` (3 days), with `Sweep` evidence `engaged: false`,
  and Doing conversations with no execute run, linked pull request or message activity, nor a
  phase change, for `DOING_EXPIRES_AFTER` (2 days) back to Discussing (Decided when the post has a
  Decision), both through the status machine's `Sweep` evidence (`circleChat/jobs/quiet.ts`),
  capturing `circle_chat_status_changed` with `cause: "quiet_sweep"`. Done and Decided never go
  Quiet. Nothing moves in shadow visibility.

- queues proactive candidates through `sweepProactiveCandidates` (`circleChat/proactive/sweep.ts`):
  stuck loops, open questions 2 to 26 hours old, the newest person message after a Decision in the
  last 15 minutes, and Discussing or Waiting conversations active in the last 15 minutes. See
  "Periodic and proactive jobs" below.

A place pass that applied a message also advances the circle's small talk window
(`advanceSmalltalkMemoryWindow`, in `circleChat/jobs/place.ts`). The send path advances the same
window, under the same job key, through `StructuringScheduling.advanceSmalltalk` for every unfiled
message (the backend's `CircleChatStructuringScheduler` and Connect's
`scheduleInboundStructuring`), and an unfiled edit through `rewindSmalltalk`, which first sets the
rewind marker.

## Final failure

- Place and re-check call `abandonPlacementPass` with the same options. It writes `failed` rows for
  the targets, which advances the implicit cursor, so a dead pass never blocks the circle. A
  window place job also releases its window.
- Batch and card refresh release their window, so the next message starts a fresh one.

**The cursor is the log.** A place pass targets pending stream messages with no primary `place`
row, plus any rows already logged under its own request key. There is no separate cursor column or
Redis key.

## Layers

The handlers need `DormantCardSearch.Default`, `CardTaskModel.Default` and `OpenRouterLive` (all in
the worker's `MainLive`), `ServerZero`, `PrismaService`, `RedisClientService`, `PosthogService`,
`AnalyticsService`, `AiObservability`, `Notifications` for the burst, and `StructuringScheduling`.

## Periodic and proactive jobs

These schedule through their own tag, `CircleChatPeriodicScheduling`
(`circleChat/periodicScheduling.ts`), whose live layer `CircleChatPeriodicSchedulerLive`
(`circleChat/periodicScheduler.ts`) is the only one of these modules that touches `BackgroundJobs`;
the worker provides it in `JobSchedulingLive`. Every job runs with `attempts: 3` and an exponential
backoff from 5 s with 0.2 jitter (`CIRCLE_CHAT_PERIODIC_JOB_OPTIONS`). A payload without `teamId` is
the cron run, which fans out one job per chat circle in organisations with `circle-chat` on.

| Job | Definition | Idempotency key | Payload | Handler |
| --- | --- | --- | --- | --- |
| `propose-circle-statuses` | `ProposeCircleStatuses` | cron `propose-circle-statuses-weekly` (Sundays 23:40 Pacific); per circle `{teamId}-{utc day}` | `{ teamId?, requestKey? }` | `sweepStatusProposals`, then `runStatusProposals` (`circleChat/proposals/`) |
| `consolidate-circle-structure` | `ConsolidateCircleStructure` | cron `consolidate-circle-structure-nightly` (23:20 Pacific); per circle `{teamId}-{day}` | `{ teamId?, requestKey?, day? }` | `sweepConsolidation`, then `runConsolidation` (`circleChat/consolidate/`). Logs suggestions only |
| `verify-proactive-candidate` | `VerifyProactiveCandidate` | `{case}-{postId}-{messageId}` for `reopens` and `answerable`, `{case}-{postId}-{utc day}` for `same_topic` and `stuck` | `{ teamId, requestKey, candidate }` | `verifyProactiveCandidate` (`circleChat/proactive/verify.ts`) |
| `extract-circle-chat-smalltalk-memory` | `ExtractCircleChatSmalltalkMemory` | cron `extract-circle-chat-smalltalk-memory-nightly` (23:30 Pacific); window `extract-circle-chat-smalltalk-memory:{teamId}-{deadlineAt}`; `{teamId}-sweep-{day}`; `{teamId}-more-{entry id}` | `{ teamId?, trigger: window \| sweep \| more }` | `runSmalltalkTrigger` (`circleChat/smalltalk/trigger.ts`); final failure moves the cursor past the window and clears the rewind marker |

Other jobs queue a proactive check with `scheduleProactiveCandidate({ teamId, candidate })`
(`circleChat/proactive/candidate.ts`) and advance the small talk window with
`advanceSmalltalkMemoryWindow({ teamId, entryId, occurredAt })` (`circleChat/smalltalk/window.ts`).
Both need `CircleChatPeriodicScheduling`; the window also needs `RedisClientService`.
