import type { JSONContent } from "@tiptap/core";
import type { CircleAgentContext } from "./contextTypes";
import type { CircleAgentChoice } from "./outcomeTools";
import type { UnpromptedClaimedTurn } from "./unpromptedState";
import type { CircleAgentUnpromptedTurnPayload } from "./unpromptedTypes";
import { sharedConversationIds } from "@reintersect/zero/mutations";
import { Effect, Match, Option } from "effect";
import {
  commitProactivePost,
  commitUnpromptedChatMessage,
  unpromptedDocument,
} from "./unpromptedCommit";
import { followUpChatMessage, followUpProactivePost } from "./unpromptedFollowUps";
import { commitSharedConversation, followUpSharedConversation } from "./unpromptedOverlap";
import { anchorMessageIdOf } from "./unpromptedState";
import { committed } from "./unpromptedTypes";
import { CircleAgentUnpromptedWrites } from "./unpromptedWrites";

export interface CommitUnpromptedChoiceOptions {
  readonly turn: UnpromptedClaimedTurn;
  readonly payload: CircleAgentUnpromptedTurnPayload;
  readonly context: CircleAgentContext;
  readonly choice: CircleAgentChoice;
}

const MISMATCHED = committed("failed");

const ANSWERED = committed("answer");

const followUpPostedReply = Effect.fn("circleAgent.unprompted.followUpPostedReply")(function* (
  { turn, payload }: CommitUnpromptedChoiceOptions,
  content: JSONContent,
) {
  const { anchor, origin } = payload;

  if (anchor._tag === "NewMessage") {
    yield* followUpChatMessage({ turn, payload, teamId: anchor.teamId, content });
  }

  if (anchor._tag === "Thread" && origin._tag === "Proactive") {
    yield* followUpProactivePost({ turn, payload, origin, postId: anchor.postId, content });
  }

  return ANSWERED;
});

const postReply = Effect.fn("circleAgent.unprompted.postReply")(function* (
  options: CommitUnpromptedChoiceOptions,
  message: string,
) {
  const writes = yield* CircleAgentUnpromptedWrites;

  const { turn, payload, context } = options;
  const posted = yield* writes.postedContent(turn.messageId);

  if (Option.isSome(posted)) return yield* followUpPostedReply(options, posted.value);

  const content = yield* unpromptedDocument({ markdown: message, context, trigger: turn.trigger });
  const { anchor, origin } = payload;

  if (anchor._tag === "NewMessage") {
    return yield* commitUnpromptedChatMessage({
      turn,
      payload,
      teamId: anchor.teamId,
      content,
    }).pipe(Effect.as(ANSWERED));
  }

  if (anchor._tag === "Thread" && origin._tag === "Proactive") {
    return yield* commitProactivePost({
      turn,
      payload,
      context,
      origin,
      postId: anchor.postId,
      anchorMessageId: anchorMessageIdOf(anchor),
      content,
    });
  }

  yield* Effect.logWarning("An unprompted reply had no place to post", {
    anchor: anchor._tag,
    origin: origin._tag,
  });

  return MISMATCHED;
});

interface OpenOptions {
  readonly title: string;
  readonly opener: string;
}

const openShared = Effect.fn("circleAgent.unprompted.openShared")(function* (
  { turn, payload, context }: CommitUnpromptedChoiceOptions,
  { title, opener }: OpenOptions,
) {
  const writes = yield* CircleAgentUnpromptedWrites;

  const { anchor, origin } = payload;

  if (anchor._tag !== "Overlap" || origin._tag !== "Overlap") return MISMATCHED;

  const posted = yield* writes.postedContent(
    sharedConversationIds(turn.plannedPostId).openerMessageId,
  );

  if (Option.isSome(posted)) {
    yield* followUpSharedConversation({ turn, payload, anchor, opener: posted.value });

    return ANSWERED;
  }

  const content = yield* unpromptedDocument({ markdown: opener, context, trigger: turn.trigger });

  return yield* commitSharedConversation({
    turn,
    payload,
    context,
    origin,
    anchor,
    title,
    opener: content,
  }).pipe(Effect.map(committed));
});

export const commitUnpromptedChoice = Effect.fn("circleAgent.unprompted.commit")(
  function* (options: CommitUnpromptedChoiceOptions) {
    const outcome = yield* Match.value(options.choice).pipe(
      Match.tag("Reply", ({ message }) => postReply(options, message)),
      Match.tag("OpenSharedConversation", (open) => openShared(options, open)),
      Match.orElse(() => Effect.succeed(committed("quiet"))),
    );

    yield* Effect.annotateCurrentSpan({
      "circle_agent.choice": options.choice._tag,
      "circle_agent.outcome": outcome.outcome,
    });

    return outcome;
  },
  (effect) =>
    effect.pipe(
      Effect.catchTags({
        EmptyAgentReplyError: () => Effect.succeed(committed("failed")),
        InvalidAgentReplyError: () => Effect.succeed(committed("failed")),
      }),
    ),
);
