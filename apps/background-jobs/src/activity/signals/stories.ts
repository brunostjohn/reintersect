import type {
  ActivityReason,
  StoryMentionSignalSchema,
  StoryNoticeSignalSchema,
} from "@reintersect/effect/schema";
import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import { type Prisma, PrismaService } from "@reintersect/database";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { Array, Effect, Option } from "effect";
import { EMPTY_ACTIVITY_FACTS } from "#lib/notifications/activityFields";
import { contextOfFacts } from "./conversation";

type StoryMentionSignal = typeof StoryMentionSignalSchema.Type;

type StoryNoticeSignal = typeof StoryNoticeSignalSchema.Type;

const LIVE_STORY_SELECT = {
  organizationId: true,
  title: true,
  titleSource: true,
} satisfies Prisma.StorySelect;

type LiveStory = Prisma.StoryGetPayload<{ select: typeof LIVE_STORY_SELECT }>;

export const storyMentionRequestIdentity = (steerId: string) => `storyMention:${steerId}`;

const loadLiveStory = Effect.fn("activity.signals.story.load")(function* (storyId: string) {
  const db = yield* PrismaService;

  const story = yield* db.story.findFirst({
    where: { id: storyId, dismissedAt: null, mergedIntoStoryId: null, archivedAt: null },
    select: LIVE_STORY_SELECT,
  });

  return Option.fromNullable(story);
});

const storyContext = ({ title, titleSource }: LiveStory) =>
  contextOfFacts({
    ...EMPTY_ACTIVITY_FACTS,
    title: Option.liftPredicate(title, (named) => named.trim() !== ""),
    titleByMachine: titleSource === "machine",
  });

export const storyMentionSignals = Effect.fn("activity.signals.storyMention")(function* ({
  payload: { steerId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly steerId: string }>) {
  const db = yield* PrismaService;

  const steer = yield* db.storySteer.findFirst({
    where: { id: steerId, kind: "edit" },
    select: { storyId: true, memberId: true, createdAt: true },
  });

  if (steer === null) return [];

  const story = yield* loadLiveStory(steer.storyId);

  if (Option.isNone(story)) return [];

  const identity = storyMentionRequestIdentity(steerId);

  return [
    {
      kind: "story-mention",
      organizationId: story.value.organizationId,
      context: storyContext(story.value),
      subject: { kind: "story", id: steer.storyId },
      occurrenceKey: identity,
      actorId: steer.memberId,
      occurredAt: steer.createdAt.getTime(),
      watchingMemberIds: [],
      audience: Array.map(memberIds, (memberId) => ({
        memberId,
        reason: "mentioned" as const,
        tier: "needsYou" as const,
        verb: null,
        target: null,
        readAt: null,
        repliedAt: null,
        request: { identity, mode: "exact" as const },
      })),
    } satisfies StoryMentionSignal,
  ];
});

interface StoryNoticeOptions {
  readonly kind: StoryNoticeSignal["kind"];
  readonly reason: ActivityReason;
  readonly storyId: string;
  readonly story: LiveStory;
  readonly occurrenceKey: string;
  readonly occurredAt: number;
  readonly memberIds: ReadonlyArray<string>;
}

const storyNoticeSignal = ({
  kind,
  reason,
  storyId,
  story,
  occurrenceKey,
  occurredAt,
  memberIds,
}: StoryNoticeOptions) =>
  ({
    kind,
    organizationId: story.organizationId,
    context: storyContext(story),
    subject: { kind: "story", id: storyId },
    occurrenceKey,
    actorId: null,
    occurredAt,
    watchingMemberIds: [],
    audience: Array.map(memberIds, (memberId) => ({
      memberId,
      reason,
      tier: "worthKnowing" as const,
      verb: null,
      target: null,
      readAt: null,
    })),
  }) satisfies StoryNoticeSignal;

interface StoryOverridePayload {
  readonly storyId: string;
  readonly revisionId: string;
  readonly activityId: string;
}

export const storyUpdatedYourTextSignals = Effect.fn("activity.signals.storyUpdatedYourText")(
  function* ({
    payload: { storyId, revisionId, activityId },
    memberIds,
  }: ActivitySignalBuilderInput<StoryOverridePayload>) {
    const story = yield* loadLiveStory(storyId);

    return Option.toArray(
      Option.map(story, (live) =>
        storyNoticeSignal({
          kind: "story-agent-updated-your-text",
          reason: "storyUpdated",
          storyId,
          story: live,
          occurrenceKey: `storyOverride:${storyId}:${revisionId}`,
          occurredAt: decodeUlidTime(activityId),
          memberIds,
        }),
      ),
    );
  },
);

interface StoryThreadPayload {
  readonly storyId: string;
  readonly notifiedAt: number;
}

type StoryThreadInput = ActivitySignalBuilderInput<StoryThreadPayload>;

interface StoryThreadOptions {
  readonly input: StoryThreadInput;
  readonly kind: StoryNoticeSignal["kind"];
  readonly reason: ActivityReason;
}

const storyThreadSignals = Effect.fn("activity.signals.storyThread")(function* ({
  input: {
    payload: { storyId, notifiedAt },
    memberIds,
  },
  kind,
  reason,
}: StoryThreadOptions) {
  const story = yield* loadLiveStory(storyId);

  return Option.toArray(
    Option.map(story, (live) =>
      storyNoticeSignal({
        kind,
        reason,
        storyId,
        story: live,
        occurrenceKey: `storyThread:${storyId}:${reason}:${notifiedAt}`,
        occurredAt: notifiedAt,
        memberIds,
      }),
    ),
  );
});

export const storyThreadReadySignals = (input: StoryThreadInput) =>
  storyThreadSignals({ input, kind: "story-thread-ready", reason: "storyWritten" });

export const storyThreadEmptySignals = (input: StoryThreadInput) =>
  storyThreadSignals({ input, kind: "story-thread-empty", reason: "storyNotFound" });

export const storyThreadFailedSignals = (input: StoryThreadInput) =>
  storyThreadSignals({ input, kind: "story-thread-failed", reason: "storyWriteFailed" });
