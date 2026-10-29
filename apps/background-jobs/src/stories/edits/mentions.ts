import type { StoryHumanEditSession } from "@reintersect/story-doc";
import { Array, Effect, Option, pipe } from "effect";
import { MAX_MENTION_RECIPIENTS } from "#exports/mentionNotifications";
import { Notifications } from "#exports/services/notifications";
import { exactEditor } from "./session.ts";
import { newMentionIds } from "./text.ts";

interface NotifyNewMentionsOptions {
  readonly session: StoryHumanEditSession;
  readonly steerId: string;
  readonly key: string;
}

export const notifyNewMentions = Effect.fn("stories.edits.notifyNewMentions")(function* ({
  session,
  steerId,
  key,
}: NotifyNewMentionsOptions) {
  const notify = yield* Notifications;

  const mentioned = pipe(
    newMentionIds(session),
    Array.filter((memberId) => !Array.contains(session.memberIds, memberId)),
    Array.take(MAX_MENTION_RECIPIENTS),
  );

  yield* Effect.annotateCurrentSpan("story.edit.new_mentions", mentioned.length);
  yield* Effect.forEach(
    mentioned,
    (mentionedMemberId) =>
      notify("story-mention", {
        payload: { steerId, mentionedMemberId },
        idempotencyKey: `${key}:${mentionedMemberId}`,
        actorId: Option.getOrUndefined(exactEditor(session)),
      }),
    { discard: true },
  );
});
