import type { ScriptCorrection, ScriptCorrectionAction } from "@reintersect/chat-structuring";
import type { SessionContext } from "@reintersect/zero";
import type { ReplayStepContext } from "#circleChat/replay/types";
import { createId } from "@paralleldrive/cuid2";
import { Effect, Match, Option, Ref } from "effect";
import {
  conversationPost,
  currentPostId,
  noteConversation,
  noteSkipped,
  replayMember,
  sentMessage,
} from "#circleChat/replay/state";
import { runReplayMutation } from "#circleChat/replay/transaction";
import { circleChatServerMutators } from "#mutations/server/circleChat";

type Action<K extends ScriptCorrectionAction["action"]> = Extract<
  ScriptCorrectionAction,
  { readonly action: K }
>;

interface CorrectionOptions<K extends ScriptCorrectionAction["action"]> {
  readonly step: ReplayStepContext;
  readonly ctx: SessionContext;
  readonly action: Action<K>;
}

interface MoveIntoOptions {
  readonly step: ReplayStepContext;
  readonly ctx: SessionContext;
  readonly commentId: string;
  readonly toPostId: string | null;
}

const moveInto = ({ step, ctx, commentId, toPostId }: MoveIntoOptions) =>
  runReplayMutation(
    circleChatServerMutators.moveMessages.effect({
      args: {
        teamId: step.world.teamId,
        messageIds: [commentId],
        toPostId,
        correctionId: createId(),
      },
      ctx,
    }),
    step.world.options.deferred,
  );

const moveMessage = Effect.fn("chatReplay.correction.move")(function* ({
  step,
  ctx,
  action,
}: CorrectionOptions<"move">) {
  const state = yield* Ref.get(step.state);

  const commentId = sentMessage(state, action.messageId);

  if (Option.isNone(commentId)) return yield* noteSkipped(step, `move of ${action.messageId}`);

  const target = conversationPost(state, action.to);

  if (Option.isSome(target)) {
    return yield* moveInto({ step, ctx, commentId: commentId.value, toPostId: target.value });
  }

  const postId = createId();

  yield* runReplayMutation(
    circleChatServerMutators.startConversation.effect({
      args: {
        teamId: step.world.teamId,
        messageId: commentId.value,
        postId,
        correctionId: createId(),
      },
      ctx,
    }),
    step.world.options.deferred,
  );
  yield* noteConversation(step, action.to, postId);
});

const unfileMessage = Effect.fn("chatReplay.correction.unfile")(function* ({
  step,
  ctx,
  action,
}: CorrectionOptions<"unfile">) {
  const commentId = sentMessage(yield* Ref.get(step.state), action.messageId);

  if (Option.isNone(commentId)) return yield* noteSkipped(step, `unfile of ${action.messageId}`);

  yield* moveInto({ step, ctx, commentId: commentId.value, toPostId: null });
});

const renameConversation = Effect.fn("chatReplay.correction.rename")(function* ({
  step,
  ctx,
  action,
}: CorrectionOptions<"rename">) {
  const postId = conversationPost(yield* Ref.get(step.state), action.conversation);

  if (Option.isNone(postId)) return yield* noteSkipped(step, `rename of ${action.conversation}`);

  yield* runReplayMutation(
    circleChatServerMutators.renameConversation.effect({
      args: {
        teamId: step.world.teamId,
        postId: postId.value,
        title: action.title,
        correctionId: createId(),
      },
      ctx,
    }),
    step.world.options.deferred,
  );
});

const setStatus = Effect.fn("chatReplay.correction.status")(function* ({
  step,
  ctx,
  action,
}: CorrectionOptions<"status">) {
  const postId = conversationPost(yield* Ref.get(step.state), action.conversation);

  if (Option.isNone(postId)) return yield* noteSkipped(step, `status of ${action.conversation}`);

  yield* runReplayMutation(
    circleChatServerMutators.setStatus.effect({
      args: {
        teamId: step.world.teamId,
        postId: postId.value,
        phase: action.phase,
        changeId: createId(),
        correctionId: createId(),
      },
      ctx,
    }),
    step.world.options.deferred,
  );
});

const mergeConversations = Effect.fn("chatReplay.correction.merge")(function* ({
  step,
  ctx,
  action,
}: CorrectionOptions<"merge">) {
  const state = yield* Ref.get(step.state);

  const posts = Option.all({
    source: conversationPost(state, action.conversation),
    target: conversationPost(state, action.into),
  });

  if (Option.isNone(posts)) {
    return yield* noteSkipped(step, `merge of ${action.conversation} into ${action.into}`);
  }

  yield* runReplayMutation(
    circleChatServerMutators.mergeConversations.effect({
      args: {
        teamId: step.world.teamId,
        sourcePostId: posts.value.source,
        targetPostId: posts.value.target,
        correctionId: createId(),
      },
      ctx,
    }),
    step.world.options.deferred,
  );
  yield* noteConversation(step, action.conversation, posts.value.target);
});

const splitConversation = Effect.fn("chatReplay.correction.split")(function* ({
  step,
  ctx,
  action,
}: CorrectionOptions<"split">) {
  const state = yield* Ref.get(step.state);

  const commentId = sentMessage(state, action.messageId);
  const source = yield* Effect.transposeMapOption(commentId, currentPostId).pipe(
    Effect.map(Option.flatten),
  );
  const split = Option.all({ commentId, source });

  if (Option.isNone(split)) return yield* noteSkipped(step, `split at ${action.messageId}`);

  const target = conversationPost(state, action.into);

  if (Option.isSome(target)) {
    return yield* moveInto({
      step,
      ctx,
      commentId: split.value.commentId,
      toPostId: target.value,
    });
  }

  const newPostId = createId();

  yield* runReplayMutation(
    circleChatServerMutators.splitConversation.effect({
      args: {
        teamId: step.world.teamId,
        postId: split.value.source,
        fromMessageId: split.value.commentId,
        newPostId,
        correctionId: createId(),
      },
      ctx,
    }),
    step.world.options.deferred,
  );
  yield* noteConversation(step, action.into, newPostId);
});

const dismissAgreed = Effect.fn("chatReplay.correction.dismissAgreed")(function* ({
  step,
  ctx,
  action,
}: CorrectionOptions<"dismissAgreed">) {
  const postId = conversationPost(yield* Ref.get(step.state), action.conversation);

  if (Option.isNone(postId)) {
    return yield* noteSkipped(step, `dismissing Agreed on ${action.conversation}`);
  }

  yield* runReplayMutation(
    circleChatServerMutators.dismissAgreed.effect({
      args: {
        teamId: step.world.teamId,
        postId: postId.value,
        dismissedAt: step.atMs,
        correctionId: createId(),
      },
      ctx,
    }),
    step.world.options.deferred,
  );
});

export const replayCorrection = Effect.fn("chatReplay.correction")(function* (
  step: ReplayStepContext,
  correction: ScriptCorrection,
) {
  const actor = replayMember(step.world, correction.actorId);

  if (Option.isNone(actor)) {
    return yield* noteSkipped(step, `correction by ${correction.actorId}`);
  }

  const { ctx } = actor.value;

  yield* Match.value(correction.correction).pipe(
    Match.discriminatorsExhaustive("action")({
      move: (action) => moveMessage({ step, ctx, action }),
      unfile: (action) => unfileMessage({ step, ctx, action }),
      rename: (action) => renameConversation({ step, ctx, action }),
      status: (action) => setStatus({ step, ctx, action }),
      merge: (action) => mergeConversations({ step, ctx, action }),
      split: (action) => splitConversation({ step, ctx, action }),
      confirmAgreed: (action) =>
        noteSkipped(step, `confirming Agreed on ${action.conversation} starts a paid Decision run`),
      dismissAgreed: (action) => dismissAgreed({ step, ctx, action }),
    }),
  );
});
