import type {
  ScriptDelete,
  ScriptEdit,
  ScriptMessage,
  ScriptReaction,
} from "@reintersect/chat-structuring";
import type { ReplayStepContext } from "#circleChat/replay/types";
import { createId } from "@paralleldrive/cuid2";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, HashMap, HashSet, Option, Ref } from "effect";
import { replayMessageDocument } from "#circleChat/replay/plan";
import {
  conversationPost,
  noteSkipped,
  replayMember,
  replayMentions,
  sentMessage,
} from "#circleChat/replay/state";
import { runReplayMutation } from "#circleChat/replay/transaction";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { commentServerMutators } from "#mutations/server/comment";
import { commentReactionServerMutators } from "#mutations/server/commentReaction";

export const replayMessage = Effect.fn("chatReplay.message")(function* (
  step: ReplayStepContext,
  message: ScriptMessage,
) {
  const state = yield* Ref.get(step.state);

  const author = replayMember(step.world, message.authorId);

  if (Option.isNone(author)) {
    return yield* noteSkipped(step, `${message.id}: written by ${message.authorId}`);
  }

  const id = createId();
  const pinned = message.pane || message.threadRootId !== undefined;
  const postId = Option.filter(conversationPost(state, message.gold), () => pinned);
  const replyTo = Option.flatMap(
    Option.fromNullable(message.replyToId ?? message.threadRootId),
    (target) => sentMessage(state, target),
  );

  yield* runReplayMutation(
    circleChatServerMutators.send.effect({
      args: {
        teamId: step.world.teamId,
        id,
        eventId: createUlid(step.atMs),
        createdAt: step.atMs,
        content: replayMessageDocument({
          text: message.text,
          mentions: replayMentions(step.world, message.mentions),
        }),
        replyToMessageId: Option.getOrUndefined(replyTo),
        postId: Option.getOrUndefined(postId),
        postSubscriberId: Option.isSome(postId) ? createId() : undefined,
      },
      ctx: author.value.ctx,
    }),
    step.world.options.deferred,
  );
  yield* Ref.update(step.state, (current) => ({
    ...current,
    messages: HashMap.set(current.messages, message.id, id),
    filedOnSend: Option.isSome(postId)
      ? HashSet.add(current.filedOnSend, message.id)
      : current.filedOnSend,
  }));
});

export const replayReaction = Effect.fn("chatReplay.reaction")(function* (
  step: ReplayStepContext,
  reaction: ScriptReaction,
) {
  const state = yield* Ref.get(step.state);

  const target = Option.all({
    actor: replayMember(step.world, reaction.actorId),
    commentId: sentMessage(state, reaction.messageId),
  });

  if (Option.isNone(target)) {
    return yield* noteSkipped(step, `reaction on ${reaction.messageId} by ${reaction.actorId}`);
  }

  yield* runReplayMutation(
    commentReactionServerMutators.create.effect({
      args: {
        emoji: reaction.emoji,
        commentId: target.value.commentId,
        id: createId(),
        createdAt: step.atMs,
      },
      ctx: target.value.actor.ctx,
    }),
    step.world.options.deferred,
  );
});

const authoredMessage = (step: ReplayStepContext, scriptMessageId: string) =>
  Ref.get(step.state).pipe(
    Effect.map((state) =>
      Option.all({
        author: Option.flatMap(
          Option.fromNullable(step.world.authors.get(scriptMessageId)),
          (personId) => replayMember(step.world, personId),
        ),
        commentId: sentMessage(state, scriptMessageId),
      }),
    ),
  );

export const replayEdit = Effect.fn("chatReplay.edit")(function* (
  step: ReplayStepContext,
  edit: ScriptEdit,
) {
  const target = yield* authoredMessage(step, edit.messageId);

  if (Option.isNone(target)) return yield* noteSkipped(step, `edit of ${edit.messageId}`);

  yield* runReplayMutation(
    commentServerMutators.edit.effect({
      args: {
        id: target.value.commentId,
        content: replayMessageDocument({ text: edit.text, mentions: [] }),
      },
      ctx: target.value.author.ctx,
    }),
    step.world.options.deferred,
  );
});

export const replayDelete = Effect.fn("chatReplay.delete")(function* (
  step: ReplayStepContext,
  deletion: ScriptDelete,
) {
  const target = yield* authoredMessage(step, deletion.messageId);

  if (Option.isNone(target)) return yield* noteSkipped(step, `delete of ${deletion.messageId}`);

  yield* runReplayMutation(
    commentServerMutators.delete.effect({
      args: { id: target.value.commentId },
      ctx: target.value.author.ctx,
    }),
    step.world.options.deferred,
  );
  yield* Ref.update(step.state, (state) => ({
    ...state,
    deleted: HashSet.add(state.deleted, deletion.messageId),
  }));
});
