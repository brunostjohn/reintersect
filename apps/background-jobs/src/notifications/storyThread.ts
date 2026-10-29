import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, Schema } from "effect";
import {
  storyThreadEmptySignals,
  storyThreadFailedSignals,
  storyThreadReadySignals,
} from "#activity/signals/stories";
import { createNotification } from "#lib/notifications/index";
import {
  STORY_NOTIFICATION_TAGS,
  storyLabel,
  storyNotificationKeys,
  storyNotificationUrl,
} from "#notifications/storyContent";

export const STORY_THREAD_READY_NOTIFICATION = "story-thread-ready";

export const STORY_THREAD_EMPTY_NOTIFICATION = "story-thread-empty";

export const STORY_THREAD_FAILED_NOTIFICATION = "story-thread-failed";

const StoryThreadPayload = Schema.Struct({
  storyId: Schema.String,
  memberId: Schema.String,
  notifiedAt: Schema.Number,
});

type StoryThreadNotice = typeof StoryThreadPayload.Type;

const loadThreadStory = Effect.fn("StoryThreadNotification.load")(function* ({
  storyId,
}: StoryThreadNotice) {
  const db = yield* PrismaService;

  const story = yield* db.story.findFirst({
    where: { id: storyId, dismissedAt: null, mergedIntoStoryId: null, archivedAt: null },
    select: {
      id: true,
      organizationId: true,
      emoji: true,
      title: true,
      _count: { select: { sources: { where: { state: "active" } } } },
    },
  });

  return Option.fromNullable(story);
});

const requesterToNotify = Effect.fn("StoryThreadNotification.membersToNotify")(function* (
  notice: StoryThreadNotice,
) {
  const db = yield* PrismaService;

  const story = yield* loadThreadStory(notice);

  if (Option.isNone(story)) return [];

  const member = yield* db.member.findFirst({
    where: {
      id: notice.memberId,
      organizationId: story.value.organizationId,
      deactivated: false,
    },
    select: { id: true },
  });

  return Option.match(Option.fromNullable(member), { onNone: () => [], onSome: ({ id }) => [id] });
});

interface ThreadContentOptions {
  readonly workflow: string;
  readonly subject: string;
  readonly body: string;
  readonly storyId: string;
}

const threadContent = ({ workflow, subject, body, storyId }: ThreadContentOptions) => ({
  tags: STORY_NOTIFICATION_TAGS,
  ...storyNotificationKeys(storyId),
  subject,
  body,
  redirectUrl: storyNotificationUrl(storyId),
  data: { workflow, storyId, tags: STORY_NOTIFICATION_TAGS },
});

export const StoryThreadReadyNotification = createNotification({
  id: STORY_THREAD_READY_NOTIFICATION,
  payload: StoryThreadPayload,
  membersToNotify: requesterToNotify,
  filterAlertRecipients: () => Effect.succeed([]),
  activity: storyThreadReadySignals,
  create: Effect.fn("StoryThreadReadyNotification.create")(function* (notice) {
    const story = yield* loadThreadStory(notice);

    return Option.getOrUndefined(
      Option.map(story, (row) =>
        threadContent({
          workflow: STORY_THREAD_READY_NOTIFICATION,
          subject: m.notifications_story_thread_ready_subject({ story: storyLabel(row) }),
          body: m.notifications_story_thread_ready_body({ count: row._count.sources }),
          storyId: row.id,
        }),
      ),
    );
  }),
});

export const StoryThreadEmptyNotification = createNotification({
  id: STORY_THREAD_EMPTY_NOTIFICATION,
  payload: StoryThreadPayload,
  membersToNotify: requesterToNotify,
  filterAlertRecipients: () => Effect.succeed([]),
  activity: storyThreadEmptySignals,
  create: Effect.fn("StoryThreadEmptyNotification.create")(function* (notice) {
    const story = yield* loadThreadStory(notice);

    return Option.getOrUndefined(
      Option.map(story, (row) =>
        threadContent({
          workflow: STORY_THREAD_EMPTY_NOTIFICATION,
          subject: m.notifications_story_thread_empty_subject({ story: storyLabel(row) }),
          body: m.notifications_story_thread_empty_body(),
          storyId: row.id,
        }),
      ),
    );
  }),
});

export const StoryThreadFailedNotification = createNotification({
  id: STORY_THREAD_FAILED_NOTIFICATION,
  payload: StoryThreadPayload,
  membersToNotify: requesterToNotify,
  filterAlertRecipients: () => Effect.succeed([]),
  activity: storyThreadFailedSignals,
  create: Effect.fn("StoryThreadFailedNotification.create")(function* (notice) {
    const story = yield* loadThreadStory(notice);

    return Option.getOrUndefined(
      Option.map(story, (row) =>
        threadContent({
          workflow: STORY_THREAD_FAILED_NOTIFICATION,
          subject: m.notifications_story_thread_failed_subject({ story: storyLabel(row) }),
          body: m.notifications_story_thread_failed_body(),
          storyId: row.id,
        }),
      ),
    );
  }),
});
