import type { NotificationActor } from "#lib/notifications/types";
import { PrismaService } from "@reintersect/database";
import { STORY_UNGATED_KEY, type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import { Effect, Option, pipe, Schema, String } from "effect";
import { storyMentionSignals } from "#activity/signals/stories";
import { createNotification } from "#lib/notifications/index";
import {
  NOTIFICATION_EXCERPT_MAX_LENGTH,
  notificationText,
  text,
} from "#lib/notifications/notificationText";
import {
  STORY_NOTIFICATION_TAGS,
  storyMentionSubject,
  storyNotificationKeys,
  storyNotificationUrl,
} from "#notifications/storyContent";
import { storyReadersAmong } from "#stories/edits/readers";
import { loadEditedStory } from "#stories/edits/story";

export const STORY_MENTION_NOTIFICATION = "story-mention";

const steerGate = (gateKey: string) =>
  gateKey === STORY_UNGATED_KEY
    ? Option.some<StoryGate | null>(null)
    : Option.map(
        Schema.decodeUnknownOption(StoryGateSchema)(gateKey),
        (gate): StoryGate | null => gate,
      );

const loadStoryMention = Effect.fn("StoryMentionNotification.load")(function* (steerId: string) {
  const db = yield* PrismaService;

  const steer = Option.fromNullable(
    yield* db.storySteer.findFirst({
      where: { id: steerId, kind: "edit" },
      select: { storyId: true, gateKey: true, memberId: true, blockId: true, afterText: true },
    }),
  );
  const story = yield* Effect.transposeMapOption(steer, ({ storyId }) =>
    loadEditedStory(storyId),
  ).pipe(Effect.map(Option.flatten));

  return Option.all({
    steer,
    story,
    gate: Option.flatMap(steer, ({ gateKey }) => steerGate(gateKey)),
  });
});

const loadAuthor = Effect.fn("StoryMentionNotification.author")(function* (memberId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findUnique({
    where: { id: memberId },
    select: { id: true, user: { select: { firstName: true, lastName: true } } },
  });

  return Option.map(
    Option.fromNullable(member),
    ({ id, user }): NotificationActor => ({
      id,
      firstName: user.firstName,
      lastName: user.lastName,
    }),
  );
});

export const StoryMentionNotification = createNotification({
  id: STORY_MENTION_NOTIFICATION,
  payload: Schema.Struct({ steerId: Schema.String, mentionedMemberId: Schema.String }),
  membersToNotify: Effect.fn("StoryMentionNotification.membersToNotify")(function* (
    { steerId, mentionedMemberId },
    { actorId },
  ) {
    const mention = yield* loadStoryMention(steerId);

    if (Option.isNone(mention)) return [];

    const { steer, story, gate } = mention.value;

    if (mentionedMemberId === actorId || mentionedMemberId === steer.memberId) return [];

    return yield* storyReadersAmong({ story, gate, memberIds: [mentionedMemberId] });
  }),
  filterAlertRecipients: () => Effect.succeed([]),
  activity: storyMentionSignals,
  create: Effect.fn("StoryMentionNotification.create")(function* ({ steerId }) {
    const mention = yield* loadStoryMention(steerId);

    if (Option.isNone(mention)) return undefined;

    const { steer, story } = mention.value;
    const author = yield* Effect.transposeMapOption(
      Option.fromNullable(steer.memberId),
      loadAuthor,
    ).pipe(Effect.map(Option.flatten));
    const body = yield* notificationText(
      [text(Option.getOrElse(Option.fromNullable(steer.afterText), () => ""))],
      { type: "comments", maxLength: NOTIFICATION_EXCERPT_MAX_LENGTH },
    );

    return {
      tags: STORY_NOTIFICATION_TAGS,
      ...storyNotificationKeys(story.row.id),
      subject: storyMentionSubject({
        story: story.row,
        authorName: pipe(
          author,
          Option.flatMapNullable(({ firstName }) => firstName),
          Option.filter((name) => String.isNonEmpty(name.trim())),
        ),
      }),
      body: body.plain,
      redirectUrl: storyNotificationUrl(story.row.id),
      data: {
        workflow: STORY_MENTION_NOTIFICATION,
        storyId: story.row.id,
        blockId: steer.blockId,
        tags: STORY_NOTIFICATION_TAGS,
        actor: Option.getOrUndefined(author),
      },
    };
  }),
});
