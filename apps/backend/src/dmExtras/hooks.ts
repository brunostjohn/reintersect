import type { DmAgentTrigger } from "@reintersect/effect/services";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import type { RecordedVoiceMemo } from "#voiceMemos/types";
import {
  BackgroundJobs,
  DM_AGENT_TURN_JOB,
  DM_REFERENCES_JOB,
  SEARCH_SYNC_JOB_OPTIONS,
  scheduleDmExtras,
  searchSyncDeduplication,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AnalyticsService } from "@reintersect/effect/services";
import {
  getLinkHrefs,
  getReferenceNodes,
  mentionsReintersect,
} from "@reintersect/tiptap/isomorphic";
import { Array, Clock, Effect, Option } from "effect";
import { circleAgentEnabled } from "#circleAgent/flag";
import { circleChatEnabled } from "#circleChat/flag";
import { scheduleVoiceMemos } from "#voiceMemos/schedule";

const DM_AGENT_TURN_RETRY = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
} as const;

export const scheduleDirectMessageSync = Effect.fn("dmExtras.scheduleSearchSync")(
  function* (messageId: string) {
    const schedule = yield* BackgroundJobs;

    yield* schedule("sync-direct-message-to-meilisearch", {
      payload: { messageId },
      ...SEARCH_SYNC_JOB_OPTIONS,
      deduplication: searchSyncDeduplication(`direct-message:${messageId}`),
    });
  },
  (effect, messageId) =>
    effect.pipe(
      Effect.catchTags({
        AddJobError: (cause) =>
          Effect.logError("Failed to schedule direct message search sync", { cause, messageId }),
        GetQueueError: (cause) =>
          Effect.logError("Failed to schedule direct message search sync", { cause, messageId }),
      }),
    ),
);

const DM_REFERENCES_RETRY = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

const holdsReference = (content: JSONContent) =>
  Array.isNonEmptyArray(getLinkHrefs(content)) ||
  Array.isNonEmptyReadonlyArray(getReferenceNodes(content));

const scheduleReferenceBinding = Effect.fn("dmExtras.scheduleReferenceBinding")(
  function* (messageId: string) {
    const schedule = yield* BackgroundJobs;

    yield* schedule(DM_REFERENCES_JOB, { payload: { messageId }, ...DM_REFERENCES_RETRY });
  },
  (effect, messageId) =>
    effect.pipe(
      Effect.catchTags({
        AddJobError: (cause) =>
          Effect.logError("Failed to schedule direct message references", { cause, messageId }),
        GetQueueError: (cause) =>
          Effect.logError("Failed to schedule direct message references", { cause, messageId }),
      }),
    ),
);

interface ScheduleWindowsOptions {
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly occurredAt: number;
}

const scheduleWindows = Effect.fn("dmExtras.scheduleWindows")(
  function* ({ fromMemberId, toMemberId, occurredAt }: ScheduleWindowsOptions) {
    yield* scheduleDmExtras({
      fromMemberId,
      toMemberId,
      activity: { id: createUlid(occurredAt), occurredAt },
    });
  },
  (effect) =>
    effect.pipe(
      Effect.catchTags({
        RedisError: (cause) =>
          Effect.logWarning("Couldn't advance a DM structuring window", { cause }),
        AddJobError: (cause) => Effect.logWarning("Couldn't schedule DM structuring", { cause }),
        GetQueueError: (cause) => Effect.logWarning("Couldn't schedule DM structuring", { cause }),
      }),
    ),
);

interface AgentMentionOptions {
  readonly ctx: SessionCtx;
  readonly messageId: string;
  readonly toMemberId: string;
  readonly trigger: Option.Option<DmAgentTrigger>;
}

const agentTrigger = (content: JSONContent, inlineReplyToAgent: boolean) => {
  if (inlineReplyToAgent) return Option.some<DmAgentTrigger>("inline_reply");

  return Option.liftPredicate<DmAgentTrigger>("mention", () => mentionsReintersect(content));
};

const editTrigger = (previousContent: Option.Option<JSONContent>, content: JSONContent) =>
  Option.liftPredicate<DmAgentTrigger>(
    "edit",
    () =>
      Option.exists(previousContent, (previous) => !mentionsReintersect(previous)) &&
      mentionsReintersect(content),
  );

const scheduleAgentMention = Effect.fn("dmExtras.scheduleAgentMention")(function* ({
  ctx,
  messageId,
  toMemberId,
  trigger,
}: AgentMentionOptions) {
  const schedule = yield* BackgroundJobs;
  const analytics = yield* AnalyticsService;

  if (toMemberId === ctx.memberId || Option.isNone(trigger)) return;

  const enabled = yield* circleAgentEnabled({ orgId: ctx.orgId, userId: ctx.userId });

  if (!enabled) return;

  yield* schedule(DM_AGENT_TURN_JOB, {
    payload: { messageId },
    idempotencyKey: messageId,
    ...DM_AGENT_TURN_RETRY,
  }).pipe(
    Effect.andThen(
      analytics.sessionFromCtx(ctx).capture("dm_agent_mentioned", {
        message_id: messageId,
        trigger: trigger.value,
        $insert_id: `dm-agent-mentioned-${messageId}`,
      }),
    ),
    Effect.catchTags({
      AddJobError: (cause) => Effect.logError("Failed to schedule a DM agent turn", { cause }),
      GetQueueError: (cause) => Effect.logError("Failed to schedule a DM agent turn", { cause }),
    }),
  );
});

export interface DirectMessageCreatedOptions {
  readonly ctx: SessionCtx;
  readonly messageId: string;
  readonly toMemberId: string;
  readonly content: JSONContent;
  readonly createdAt: number;
  readonly inlineReplyToAgent: boolean;
  readonly voiceMemos: ReadonlyArray<RecordedVoiceMemo>;
}

export const afterDirectMessageCreated = Effect.fn("dmExtras.afterCreated")(function* ({
  ctx,
  messageId,
  toMemberId,
  content,
  createdAt,
  inlineReplyToAgent,
  voiceMemos,
}: DirectMessageCreatedOptions) {
  yield* scheduleDirectMessageSync(messageId);
  yield* scheduleVoiceMemos({ ctx, surface: "dm", circleId: null, memos: voiceMemos }).pipe(
    Effect.catchTags({
      AddJobError: (cause) =>
        Effect.logError("Failed to schedule voice memo transcription", { cause }),
      GetQueueError: (cause) =>
        Effect.logError("Failed to schedule voice memo transcription", { cause }),
    }),
  );

  const enabled = yield* circleChatEnabled({ orgId: ctx.orgId, userId: ctx.userId });

  if (!enabled) return;

  yield* Effect.when(scheduleReferenceBinding(messageId), () => holdsReference(content));
  yield* scheduleWindows({ fromMemberId: ctx.memberId, toMemberId, occurredAt: createdAt });
  yield* scheduleAgentMention({
    ctx,
    messageId,
    toMemberId,
    trigger: agentTrigger(content, inlineReplyToAgent),
  });
});

export interface DirectMessageEditedOptions {
  readonly ctx: SessionCtx;
  readonly messageId: string;
  readonly previousContent: Option.Option<JSONContent>;
  readonly content: JSONContent;
}

export const afterDirectMessageEdited = Effect.fn("dmExtras.afterEdited")(function* ({
  ctx,
  messageId,
  previousContent,
  content,
}: DirectMessageEditedOptions) {
  const db = yield* PrismaService;

  yield* scheduleDirectMessageSync(messageId);

  const enabled = yield* circleChatEnabled({ orgId: ctx.orgId, userId: ctx.userId });

  if (!enabled) return;

  yield* scheduleReferenceBinding(messageId);

  const nowMs = yield* Clock.currentTimeMillis;
  const message = yield* db.memberChatMessage
    .findUnique({
      where: { id: messageId },
      select: { fromMemberId: true, toMemberId: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.transposeMapOption(message, (pair) =>
    scheduleWindows({ ...pair, occurredAt: nowMs }),
  );
  yield* Effect.transposeMapOption(message, ({ toMemberId }) =>
    scheduleAgentMention({
      ctx,
      messageId,
      toMemberId,
      trigger: editTrigger(previousContent, content),
    }),
  );
});

export const afterDirectMessageDeleted = Effect.fn("dmExtras.afterDeleted")(function* (
  messageId: string,
) {
  yield* scheduleDirectMessageSync(messageId);
});
