# Circle chat structuring jobs

The registry for the structuring jobs, plus the circle agent's proactive and unprompted jobs
([Proactive and unprompted jobs](#proactive-and-unprompted-jobs)). The definitions live in
`src/jobDefinitions/`, the job implementations in `src/jobs/`, the handlers in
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
| `circle-chat-agent-mention` | `CircleChatAgentMention` | `{messageId}`, immediate, 8 attempts, waits up to 15 s inside the job for the place pass | `{ teamId, messageId, triggeredByMemberId, reason }` | `runAgentMention` (`circleChat/mention/run.ts`), scheduled by the backend's `circleChat.send`, which also shows Reintersect typing on the circle chat. The job keeps that entry alive while it waits for the place pass and files (`typingUntilHandOff`), leaves it for the turn it schedules, drops it when it schedules none, and leaves it to the TTL on a failed attempt; `onFinalFailure` (`clearAgentMentionTyping`, `circleChat/mention/typing.ts`) drops it when the attempts run out. See [Circle agent: typing entry](/architecture/circle-agent#context) |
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
| Card | `refresh-conversation-card:{postId}` | quiet 15 s, max 90 s | The backend for a message filed into the conversation, a reaction on one of its messages or a correction that touches it, a placement's `followUps.cardRefresh`, the circle agent filing a request it changed another conversation's status for (`fileStatusRequest`, both conversations), and the settled wake |
| Ambient | `circle-agent-ambient:{teamId}` | quiet 30 s, max 120 s, at most 20 (`AMBIENT_WINDOW`, `ambient/window.ts`) | The backend after every `circleChat.send` that files or leaves a person message, through `StructuringScheduling.advanceAmbient`, and a voice memo's claim once it is both ready and filed (`claimVoiceMemosForAmbient` from `@reintersect/database/voiceMemoAmbient`, from the transcript fan-out or from placement follow-ups through `wakeAmbientForPlacedMemos` in `voiceMemos/proactive.ts`, or from the backend scheduler for a request's `filedMessageIds`), at the claim time, which it stores as `VoiceMemo.ambientAt`. The level gate lives in the job, so the send path doesn't change. See [Proactive and unprompted jobs](#proactive-and-unprompted-jobs) |
| Run steer | `circle-run-steer:{runId}` | quiet 3 s, max 10 s, at most 5 (`RUN_STEER_WINDOW`, `runSteer/window.ts`) | The backend after a `circleChat.send` or `comment.create` into a conversation with a live execute run still shared with that circle (`deferRunSteer`), skipping mentions, and placement follow-ups for messages filed into one later (`steerRunsForFiling`), through `StructuringScheduling.advanceRunSteer` |

Every window reads only published messages. A message sent while its uploads are in flight is
written `uploadStaged` with no stream entry and wakes no window; every loader here excludes it
(`PUBLISHED_COMMENT` from `src/lib/publishedMessages.ts`, carried by the stream constant in
`load/rows.ts` and by `structuringInputWhere` and `postInputWhere` in `load/crossable.ts`). Its
publish moves `createdAt` to the publish time and advances the windows as a send does, so the
loaders keep reading `createdAt` and the message lands in the window its publish woke.
`drop-abandoned-staged-messages` deletes staged rows older than 24 hours.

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
  unheard message asks something, carries a work cue, comes from someone the card waits on or
  might resolve an outside wait (`needsStatusModel`: a question or request act, a bare mention, a
  finished or doing statement or an acknowledgement of finished work or an answer;
  `waitedOnReplies`: a person in `CardState.waitingOn` writing, on a window that holds the whole
  conversation; `needsRelayCheck` in `cards/externalRelay.ts`: any message newer than the oldest
  open outside wait, so the status task can say in `relayed` which waits a message answered; all
  newer than the last status row heard;
  `AI_STRUCTURING_STATUS_GATE=false` asks every time. When the waited-on reply is the only cue, so
  neither `needsStatusModel` nor `needsRelayCheck` fires, the status task runs on the request
  close prompt `2026-10-24.3` instead of `2026-10-24.2`, and
  `resolveCardStatus` keeps only a Done the check reads as a fulfilled request closing on one of
  those replies, and drops any other answer, logged as `overridden`) and the settled task when `settledAsk` asks, and writes the model result with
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
| `filed` | The apps filing event (`scheduleAppMessageFiled`), `steerRunsForFiling` for every filed message, and `wakeAmbientForPlacedMemos` (`voiceMemos/proactive.ts`) for the ones filed for the first time on any pass: each ready, unclaimed voice memo on them is claimed for the ambient window |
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

Structuring itself has no spend cap. Every structuring task calls its model whatever the
organisation has spent, because the logged inputs and answers are training data. Each call's cost
stays on its log row (`costUsd`) and its `$ai_generation` event. A broader
`STRUCTURING_DAILY_USD_CAP` is decided but not built.

Proactive detection is the exception. It runs on Reintersect's own OpenRouter key and Jev for
every chat circle at Low or above, so two per-workspace counters, kept in Redis per UTC day with a
two-day expiry (`circleChat/proactive/spend.ts`), gate it:

| Counter | Key | Cap | Counts | Checked by |
| --- | --- | --- | --- | --- |
| Detection spend | `circle-chat:proactive-spend:{organizationId}:{utc day}` | `STRUCTURING_PROACTIVE_DAILY_USD_CAP`, default 5 USD | `INCRBYFLOAT` of each paid judge call's `costUsd` (`reopens`, `same_topic`), recorded by `proactive/judges.ts`; a call with no reported cost counts 0.01 USD (`UNPRICED_PROACTIVE_CALL_USD`) | `spendAllowed`: the detection gate (`detectSteps.ts`) and the overlap gate (`overlap/gate.ts`) |
| Ambient Jev calls | `circle-chat:ambient-jev:{organizationId}:{utc day}` | `AMBIENT_JEV_DAILY_CALLS_CAP`, default 2,000 | `INCR` after every Jev attempt, retries included, success or not (`ambient/jev.ts`, `circleAgent/watches/jev.ts`, `runSteer/jev.ts`) | `jevCallAllowed`: the ambient gate, which logs a `budget` row when the cap is reached, and the watch sweep, which skips the workspace without moving its cursor |

Both fail closed: when Redis can't be read, the check answers "not allowed" and logs a warning. A
failed write logs and moves on, so a Redis blip can undercount but never blocks a pass. The
unprompted turns themselves run on the workspace's own subscriptions, not this key, and are bounded
by the level budgets instead (see [Circle agent: Levels and budgets](/architecture/circle-agent#levels-and-budgets)).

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

- queues proactive candidates through `sweepProactiveCandidates` (`circleChat/proactive/sweep.ts`),
  which now finds only two kinds: `stuck` (a conversation that agreed or waited and went idle, due
  after the circle level's stuck nudge: never at Low, 2 days at Medium, 1 day at High) and
  `unanswered` (an open question up to 26 hours old, due after the level's who-knows delay: 2 h,
  30 min, 10 min). It skips a candidate whose request key already has a detection row in
  `CircleTaskLog` (task `ambient`, pass `sweep`), unless that row was a `budget` or `voice` skip
  more than an hour old, and queues `verify-proactive-candidate` keyed
  `{requestKey}-{hour bucket}` (`PROACTIVE_SWEEP_RETRY`). The old `reopens`, `answerable` and
  `same_topic` candidates are gone: the ambient lane finds reopened Decisions and the overlap lane
  finds the same work in two circles. See "Periodic and proactive jobs" below.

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
| `verify-proactive-candidate` | `VerifyProactiveCandidate` | `sweep-{act}-{postId}-{messageId \| utc day}-{hour bucket}`, the detection request key plus the sweep's hourly retry bucket | `{ teamId, requestKey, candidate }`, where `candidate` is `stuck { postId }` or `unanswered { postId, messageId }` | `verifyProactiveCandidate` (`circleChat/proactive/verify.ts`), now a bridge: it opens the circle and calls `detectAndSchedule` with lane `sweep`. Needs `CircleAgentUnpromptedScheduling` in its layer |
| `extract-circle-chat-smalltalk-memory` | `ExtractCircleChatSmalltalkMemory` | cron `extract-circle-chat-smalltalk-memory-nightly` (23:30 Pacific); window `extract-circle-chat-smalltalk-memory:{teamId}-{deadlineAt}`; `{teamId}-sweep-{day}`; `{teamId}-more-{entry id}` | `{ teamId?, trigger: window \| sweep \| more }` | `runSmalltalkTrigger` (`circleChat/smalltalk/trigger.ts`); final failure moves the cursor past the window and clears the rewind marker |

Only the structuring sweep queues a proactive check, through
`CircleChatPeriodicScheduling.proactiveCheck`. Other jobs advance the small talk window with
`advanceSmalltalkMemoryWindow({ teamId, entryId, occurredAt })` (`circleChat/smalltalk/window.ts`),
which needs `CircleChatPeriodicScheduling` and `RedisClientService`.

## Proactive and unprompted jobs

The circle agent's unprompted lanes (see
[Circle agent: Proactive turns](/architecture/circle-agent#proactive-turns)). Detection logs one
`CircleTaskLog` row per look (task `ambient` with pass `ambient` or `sweep`, or task `overlap`)
before it schedules anything, and `circle-agent-unprompted-turn` decides whether to speak. Every
lane checks the kill switch `CIRCLE_AGENT_PROACTIVE` first.

| Job | Definition | Idempotency key | Payload | Handler |
| --- | --- | --- | --- | --- |
| `circle-agent-ambient` | `CircleAgentAmbient` (3 attempts from 2 s, 0.3 jitter, `AMBIENT_JOB_OPTIONS`) | `circle-agent-ambient:{teamId}-{deadlineAt}` (the quiet window key); the pass's request key is `circle-agent-ambient-{teamId}-{deadlineAt}` | `{ teamId, deadlineAt }` | `runAmbientPass` (`circleChat/ambient/pass.ts`) under `whenWindowDue`. Gates on the kill switch, the effective level, the workspace's `circle-agent` flag, the pool status, the circle and workspace budgets (`proactiveBudget` at the `detection` stage) and the Jev call cap, drops conversations whose voice is held, asks Jev about at most 2 conversations, then `detectAndSchedule`. Logs only `below`, `jev_failed` or `budget` itself. An answered reply hint doesn't hold the conversation for this speaker. `onFinalFailure` releases the window |
| `find-conversation-overlap` | `FindConversationOverlap` (2 attempts from 5 s, 0.2 jitter) | `{postId}-{30-minute bucket}`, 2 minutes delayed (`overlap/job.ts`) | `{ teamId, postId }` | `findConversationOverlap` (`circleChat/overlap/find.ts`), scheduled by the card describe refresh through `StructuringScheduling.findOverlap`. The kill switch, an ineligible source or the workspace's `circle-agent` flag being off writes no row; otherwise one `overlap` row per pass, then an `overlap` turn |
| `circle-agent-unprompted-turn` | `CircleAgentUnpromptedTurn` (2 attempts from 5 s, 0.2 jitter, `UNPROMPTED_TURN_RETRY_OPTIONS`) | `circle-agent-{kind}-{sourceKey}` (`unpromptedJobKey`, kind `proactive`, `overlap`, `routine` or `watch`); never a `circle-agent-post-*` or `circle-agent-reply-*` id | `{ organizationId, circleId, sourceKey, anchor, origin, connectionMemberId }` | `runCircleAgentUnpromptedTurn` (`circleAgent/unpromptedTurn.ts`). Scheduled through `CircleAgentUnpromptedScheduling` (`unpromptedScheduling.ts`, in `JobSchedulingLive`), which answers `unavailable` for a disabled kill switch, an external or connected circle or an empty pool, and `duplicate` for a retained job id. Holds `circle-agent-unprompted:{postId}` for each anchor post, never the person thread lock. A proactive `Thread` turn waits up to 20 seconds for a reply hint still being generated on the anchor or the conversation's newest messages (`unpromptedHint.ts`, the `answer-reply-question` job state by its deterministic id) and loads it as `<hint>` material. A `Thread` commit re-checks the budget at the `commit` stage inside the voice claim. `onFinalFailure` (`failCircleAgentUnpromptedTurn`) completes the turn as `failed` |
| `follow-up-meeting-steps` | `FollowUpMeetingSteps` (3 attempts from 5 s, 0.2 jitter, `MEETING_STEPS_JOB_OPTIONS`) | `{callId}-{stage}-t{transcriptVersion}`, and `{callId}-{stage}-t{transcriptVersion}-s{speakerRevision}` after a speaker relabel; `reintersect` runs at once, `unowned` 3 hours later (`MEETING_UNOWNED_STEP_DELAY`) | `{ callId, stage }`, where `stage` is `reintersect` or `unowned` | `followUpMeetingSteps` (`circleChat/proactive/meetingSteps.ts`), scheduled by `scheduleMeetingSteps` from `recordCallSummary` and `recordRefreshedCallSummary` for circle calls only. Stops for the kill switch, a call without a ready recap, a closed circle or an effective level of Mentions. Re-reads the recap (a step that gained an owner drops out; `no_steps` when none is left), writes the stage's `followUp` note or rewrites an active one Reintersect wrote, and unless a `sweep-follow_up-{postId}-` detection since the note was `applied`, calls `detectAndSchedule` (lane `sweep`, act `follow_up`) with the meeting's end and the runs started from the conversation since then as brief evidence (`meetingStepsBrief.ts`). Needs `CircleAgentUnpromptedScheduling` in its layer. See [Circle agent: Proactive turns](/architecture/circle-agent#proactive-turns) |
| `score-proactive-outcomes` | `ScoreProactiveOutcomes` (concurrency 1) | cron `score-proactive-outcomes-hourly`, at :30 every hour (Pacific) | `{}` | `scoreProactiveOutcomes` (`circleChat/proactive/outcomes.ts`): scores `ProactiveMessage` rows aged 1 hour to 3 days, 200 a batch, as acted, replied, dismissed or ignored, writes a `ProactiveFeedbackEvent` with the `signal`, and captures `circle_chat_proactive_scored`. Overlap pointer notes get `scoredAt` and no outcome |
| `sweep-circle-agent-routines` | `SweepCircleAgentRoutines` (concurrency 1) | cron `sweep-circle-agent-routines-minutely`, every minute | `{}` | `sweepCircleAgentRoutines` (`circleAgent/routines/sweep.ts`): claims each due routine with a compare and set on `nextRunAt`, computes the next run with Effect `Cron.next` in the routine's zone, records a run more than 2 hours late as `missed`, and otherwise enqueues `circle-agent-routine-run`; a failed enqueue puts `nextRunAt` back to the planned time, so the next sweep claims the run again |
| `circle-agent-routine-run` | `CircleAgentRoutineRun` (3 attempts from 5 s, 0.2 jitter) | `{routineId}-{plannedAt}` | `{ routineId, plannedAt }` | `runCircleAgentRoutine` (`circleAgent/routines/run.ts`): pauses the routine (`circleShared`) when its circle became external or connected, otherwise schedules a `routine` turn with a `NewMessage` anchor |
| `sweep-circle-agent-watches` | `SweepCircleAgentWatches` (concurrency 1) | cron `sweep-circle-agent-watches-frequent`, every 5 minutes | `{}` | `sweepCircleAgentWatches` (`circleAgent/watches/sweep.ts`): returns at once when the kill switch is off. Per workspace with active watches, skips a workspace whose `circle-agent` flag is off or that is past the Jev call cap without moving its cursor, then searches the public circles (at most 200, not the home circle) from the `CircleAgentWatchSweep` cursor to 2 minutes ago, asks Jev about the best 3 candidates per watch (fails closed), saves `CircleAgentWatchHit` rows and enqueues `circle-agent-watch-fire` |
| `circle-agent-watch-fire` | `CircleAgentWatchFire` (3 attempts from 5 s, 0.2 jitter) | `{watchId}-{sweep tick}` | `{ watchId, hitIds }` | `fireCircleAgentWatch` (`circleAgent/watches/fire.ts`): pauses a watch whose home circle became shared, otherwise starts a `watch` turn in the home circle (at most 3 a day per watch), marks the hits fired and captures `circle_agent_watch_matched` |
| `sweep-circle-agent-notes` | `SweepCircleAgentNotes` (concurrency 1) | cron `sweep-circle-agent-notes-frequent`, every 10 minutes | `{}` | `sweepCircleAgentNotes` (`circleAgent/notepad/sweep.ts`): deletes expired active notes and done notes after 14 days |
| `circle-run-steer` | `CircleRunSteer` (3 attempts from 2 s, 0.3 jitter, `RUN_STEER_JOB_OPTIONS`) | `circle-run-steer:{runId}-{deadlineAt}` (the quiet window key); the pass's request key is `circle-run-steer-{runId}-{deadlineAt}` | `{ runId, deadlineAt }` | `runSteerPass` (`circleChat/runSteer/pass.ts`) under `whenWindowDue`. Stops for the kill switch, a run that ended or is no longer shared with the post's circle, or the workspace's `circle-agent` flag. Judges each unjudged person message with Jev (`steers` at least 0.8, `aside` at most 0.3), under `withAiPrivacyWhen` when the conversation holds non-native messages, writes one `run_steer` `CircleTaskLog` row (with that `privacy`) before forwarding and reuses it on a retry, forwards accepted messages as steers (`forwardSteer`, deterministic queue row ids) and leaves a `run_steer` └ note through the voice arbiter. Jev calls count against `AMBIENT_JEV_DAILY_CALLS_CAP`. `onFinalFailure` releases the window. See [Circle agent: Steering runs](/architecture/circle-agent#steering-runs) |
| `circle-agent-run-report` | `CircleAgentRunReport` (3 attempts from 5 s, 0.2 jitter) | `{runId}-{streamId}`, 10 seconds delayed (`RUN_REPORT_DELAY`); a busy thread reschedules under `{sourceKey}-wait-{n}` | `{ runId, streamId, postId, failed }` | `runCircleAgentRunReport` (`circleAgent/runReport/run.ts`) under `withDiscordContentPrivacy([postId])`, scheduled by `runGeneration`'s finalizer for every execute generation started from a conversation that a person didn't stop, including one that failed during setup (`scheduleSetupFailureReport`). Skips a run that is generating again, one no longer shared with the post's circle, one whose earlier report already said it finished, and a workspace with `circle-agent` off; otherwise runs a `runReport` turn keyed `circle-agent-run-report-{runId}-{streamId}`. A skip after a busy-thread retry completes the already claimed turn as `quiet`; `onFinalFailure` (`failCircleAgentRunReport`) completes it as `failed`. Not gated by `CIRCLE_AGENT_PROACTIVE`. See [Circle agent: Run reports](/architecture/circle-agent#run-reports) |
| `circle-agent-video-wait` | `CircleAgentVideoWait` | `{turnId}-{assetId}`, then `-{attempt}` per hop, 30 seconds apart | `{ assetId, organizationId, postId, threadRootId, requestedByMemberId, turnId, attempt }` | `runCircleAgentVideoWait` (`circleAgent/videoWait.ts`): up to 60 hops, then a check back due now on the same thread once the video settles and the waiting turn has completed |
| `dm-agent-video-wait` | `DmAgentVideoWait` | as above | `{ turnId, assetId, attempt }` | `runDmAgentVideoWait` (`dmExtras/agent/videoWait.ts`): a new DM turn on the original request, source key `dm-agent-video:{turnId}:{assetId}`. `onFinalFailure` marks that turn failed |
| `sweep-workspace-model-pools` | `SweepWorkspaceModelPools` (concurrency 1) | cron `sweep-workspace-model-pools-frequent`, every 5 minutes | `{}` | `sweepWorkspaceModelPools` (`modelPool/sweep.ts`): refreshes every pool's `WorkspaceModelPoolStatus` and queues `workspace-model-account-lapsed` for accounts whose refresh failed in the last two days; first, `clearReconnectedModelAccounts` (`activity/modelAccounts.ts`) settles the Reconnect request on Activity rows whose account works again or is gone |

The crons are in `frequentCrons` and in `localDevelopmentCrons`. A detection or overlap row is the
audit trail: `output.verdict` is `look`, `below`, `budget`, `voice`, `judge_rejected`,
`jev_failed` or `scheduled` (`ProactiveTaskOutcomeSchema`). The level budgets count rows whose
`outcome` is `applied` as turns: a detection that scheduled its turn. A turn that skips before it
claims (kill switch, workspace flag off) marks its detection `failed`, so it stops counting. The
reopens judge isn't asked again for the same conversation and the same Decisions within 24 hours
(`judged_recently`, logged as `judge_rejected`).

**Deploy note.** `verify-proactive-candidate` jobs queued with the old payload (`reopens`,
`answerable` or `same_topic` candidates) fail to decode once at deploy and are dropped.

## Environment

| Variable | Default | Effect |
| --- | --- | --- |
| `CIRCLE_AGENT_PROACTIVE` | `true` | The ops kill switch. `false` stops every unprompted lane: the ambient gate, detection, the overlap pass, the unprompted scheduler and the turn. Mentions, follow-ups and check backs keep working |
| `STRUCTURING_PROACTIVE_DAILY_USD_CAP` | `5` | Per-workspace daily cap in USD on paid detection judges (see [Spend](#spend)) |
| `AMBIENT_JEV_DAILY_CALLS_CAP` | `2000` | Per-workspace daily cap on ambient Jev calls |
| `AI_CIRCLE_AGENT_AMBIENT_JEV_MODEL` | `jev-1.13.0` | The Jev model the ambient pass asks |

Removed: `STRUCTURING_PROACTIVE_REOPENS_MODE`, `STRUCTURING_PROACTIVE_SAME_TOPIC_MODE`,
`STRUCTURING_PROACTIVE_ANSWERABLE_MODE` and `STRUCTURING_PROACTIVE_STUCK_MODE` (proactive speaking
has no shadow mode any more), and `AI_STRUCTURING_ANSWERABLE_MODEL` with the rest of the
`AI_STRUCTURING_ANSWERABLE_*` route (the `answerable` task is retired). Delete them from deployed
environments.
