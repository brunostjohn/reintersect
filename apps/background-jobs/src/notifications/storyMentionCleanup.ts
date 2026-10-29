import type { StoryGate } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option, Schema } from "effect";
import { cancelMemberRequests } from "#activity/cancelRequests";
import { storyMentionRequestIdentity } from "#activity/signals/stories";
import { deleteNotificationsById } from "#lib/notifications/cleanup";
import { STORY_MENTION_NOTIFICATION } from "#notifications/storyMention";
import { NotificationKeys } from "#notifications/utils";
import { storyReadersAmong } from "#stories/edits/readers";
import { loadEditedStory } from "#stories/edits/story";

const MentionBlockSchema = Schema.Struct({ blockId: Schema.String });

export interface DropStoryMentionsOptions {
  readonly storyId: string;
  readonly blockIds: ReadonlyArray<string>;
  readonly keepReadersOf: Option.Option<StoryGate>;
}

export const dropStoryMentionNotifications = Effect.fn("notifications.storyMention.drop")(
  function* ({ storyId, blockIds, keepReadersOf }: DropStoryMentionsOptions) {
    const db = yield* PrismaService;

    const rows = yield* db.notification.findMany({
      where: {
        notificationType: STORY_MENTION_NOTIFICATION,
        deleteKeys: { has: NotificationKeys.story(storyId) },
      },
      select: { id: true, memberId: true, data: true },
    });
    const onBlocks = Array.filter(rows, ({ data }) =>
      Option.exists(Schema.decodeUnknownOption(MentionBlockSchema)(data), ({ blockId }) =>
        Array.contains(blockIds, blockId),
      ),
    );
    const steers = yield* db.storySteer.findMany({
      where: { storyId, kind: "edit", blockId: { in: [...blockIds] } },
      select: { id: true },
    });
    const requestIdentities = Array.map(steers, ({ id }) => storyMentionRequestIdentity(id));

    if (Array.isEmptyReadonlyArray(onBlocks) && Array.isEmptyReadonlyArray(requestIdentities)) {
      return Array.empty<string>();
    }

    const holders = yield* db.activityItem.findMany({
      where: { subjectKey: activitySubjectKey("story", storyId), hasOpenRequest: true },
      select: { memberId: true },
    });
    const candidates = Array.dedupe(
      Array.map([...onBlocks, ...holders], ({ memberId }) => memberId),
    );
    const story = yield* loadEditedStory(storyId);
    const readers = yield* Option.match(Option.all({ story, gate: keepReadersOf }), {
      onNone: () => Effect.succeed(Array.empty<string>()),
      onSome: ({ story: edited, gate }) =>
        storyReadersAmong({ story: edited, gate, memberIds: candidates }),
    });
    const kept = HashSet.fromIterable(readers);

    const dropped = yield* deleteNotificationsById(
      Array.filterMap(onBlocks, ({ id, memberId }) =>
        Option.liftPredicate(id, () => !HashSet.has(kept, memberId)),
      ),
    );

    yield* cancelMemberRequests({
      subject: { kind: "story", id: storyId },
      memberIds: Array.filter(candidates, (memberId) => !HashSet.has(kept, memberId)),
      requestIdentities,
    });

    return dropped;
  },
);
