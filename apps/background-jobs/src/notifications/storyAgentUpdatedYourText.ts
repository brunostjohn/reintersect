import { PrismaService } from "@reintersect/database";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { StoryGateSchema, UlidSchema } from "@reintersect/effect/schema";
import { Array, DateTime, Duration, Effect, HashMap, Option, Schema } from "effect";
import { storyUpdatedYourTextSignals } from "#activity/signals/stories";
import { createNotificationEpisode } from "#lib/notifications/index";
import {
  STORY_NOTIFICATION_TAGS,
  storyNotificationKeys,
  storyNotificationUrl,
  storyUpdatedYourTextContent,
} from "#notifications/storyContent";
import { storyReadersAmong } from "#stories/edits/readers";
import { loadEditedStory } from "#stories/edits/story";

export const STORY_AGENT_UPDATED_YOUR_TEXT_NOTIFICATION = "story-agent-updated-your-text";

class StoryOverrideGoneError extends Schema.TaggedError<StoryOverrideGoneError>()(
  "StoryOverrideGoneError",
  { storyId: Schema.String, revisionId: Schema.String },
) {}

const IMMEDIATE = { maximumDuration: Duration.zero, quietPeriod: Duration.zero };

const QUIET_DAILY_EPISODE = { alertOnUpdate: false, initial: IMMEDIATE, subsequent: IMMEDIATE };

const StoryAgentUpdatedYourTextPayload = Schema.Struct({
  storyId: Schema.String,
  revisionId: Schema.String,
  activityId: UlidSchema,
  blocks: Schema.Array(
    Schema.Struct({ blockId: Schema.String, gate: Schema.NullOr(StoryGateSchema) }),
  ),
});

type StoryAgentUpdatedYourText = typeof StoryAgentUpdatedYourTextPayload.Type;

export const storyOverrideGroupId = ({
  storyId,
  activityId,
}: Pick<StoryAgentUpdatedYourText, "storyId" | "activityId">) =>
  `${storyId}:${DateTime.formatIsoDateUtc(DateTime.unsafeMake(decodeUlidTime(activityId)))}`;

const loadOverride = Effect.fn("StoryAgentUpdatedYourTextNotification.load")(function* ({
  storyId,
  revisionId,
  blocks,
}: StoryAgentUpdatedYourText) {
  const db = yield* PrismaService;

  const story = yield* loadEditedStory(storyId);
  const op = yield* db.storyRevisionOp.findFirst({
    where: {
      storyId,
      revisionId,
      blockId: { in: Array.map(blocks, ({ blockId }) => blockId) },
      why: { not: null },
    },
    select: { why: true },
  });

  return Option.all({
    story,
    why: Option.flatMapNullable(Option.fromNullable(op), ({ why }) => why),
  });
});

interface OverrideContentOptions {
  readonly payload: StoryAgentUpdatedYourText;
  readonly firstActivityId: string;
  readonly throughActivityId: string;
}

const overrideContent = Effect.fn("StoryAgentUpdatedYourTextNotification.content")(function* ({
  payload,
  firstActivityId,
  throughActivityId,
}: OverrideContentOptions) {
  const override = yield* loadOverride(payload);

  return Option.map(override, ({ story, why }) => ({
    ...storyUpdatedYourTextContent({ story: story.row, why }),
    tags: STORY_NOTIFICATION_TAGS,
    ...storyNotificationKeys(payload.storyId),
    redirectUrl: storyNotificationUrl(payload.storyId),
    data: {
      workflow: STORY_AGENT_UPDATED_YOUR_TEXT_NOTIFICATION,
      storyId: payload.storyId,
      revisionId: payload.revisionId,
      firstActivityId,
      throughActivityId,
    },
  }));
});

export const StoryAgentUpdatedYourTextNotification = createNotificationEpisode({
  id: STORY_AGENT_UPDATED_YOUR_TEXT_NOTIFICATION,
  payload: StoryAgentUpdatedYourTextPayload,
  digest: () => QUIET_DAILY_EPISODE,
  membersToNotify: Effect.fn("StoryAgentUpdatedYourTextNotification.membersToNotify")(
    function* (payload) {
      const db = yield* PrismaService;

      const override = yield* loadOverride(payload);

      if (Option.isNone(override)) return [];

      const origins = yield* db.storyBlockOrigin.findMany({
        where: {
          storyId: payload.storyId,
          blockId: { in: Array.map(payload.blocks, ({ blockId }) => blockId) },
        },
        select: { blockId: true, lastHumanEditorIds: true },
      });
      const editors = HashMap.fromIterable(
        Array.map(
          origins,
          ({ blockId, lastHumanEditorIds }) => [blockId, lastHumanEditorIds] as const,
        ),
      );
      const readers = yield* Effect.forEach(payload.blocks, ({ blockId, gate }) =>
        storyReadersAmong({
          story: override.value.story,
          gate,
          memberIds: Option.getOrElse(HashMap.get(editors, blockId), () => []),
        }),
      );

      return Array.dedupe(Array.flatten(readers));
    },
  ),
  extractActivity: ({ activityId }) =>
    Effect.sync(() => ({ id: activityId, occurredAt: decodeUlidTime(activityId) })),
  extractGroupId: (payload) => Effect.sync(() => storyOverrideGroupId(payload)),
  filterAlertRecipients: () => Effect.succeed([]),
  activity: storyUpdatedYourTextSignals,
  createFirst: Effect.fn("StoryAgentUpdatedYourTextNotification.createFirst")(function* (payload) {
    const content = yield* overrideContent({
      payload,
      firstActivityId: payload.activityId,
      throughActivityId: payload.activityId,
    });

    return yield* Option.match(content, {
      onNone: () =>
        new StoryOverrideGoneError({ storyId: payload.storyId, revisionId: payload.revisionId }),
      onSome: Effect.succeed,
    });
  }),
  createDigested: ({ payload, current, throughActivityId }) =>
    Effect.map(
      overrideContent({ payload, firstActivityId: current.firstActivityId, throughActivityId }),
      Option.getOrUndefined,
    ),
});
