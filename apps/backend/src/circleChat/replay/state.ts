import type {
  ReplayMention,
  ReplayState,
  ReplayStepContext,
  ReplayWorld,
} from "#circleChat/replay/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option, Ref } from "effect";

export const INITIAL_REPLAY_STATE: ReplayState = {
  messages: HashMap.empty(),
  filedOnSend: HashSet.empty(),
  deleted: HashSet.empty(),
  conversations: HashMap.empty(),
  revisions: HashMap.empty(),
  skipped: [],
  failed: [],
};

export const replayMember = (world: ReplayWorld, personId: string) =>
  Option.fromNullable(world.members.get(personId));

export const replayMentions = (world: ReplayWorld, personIds: ReadonlyArray<string>) =>
  Array.filterMap(personIds, (personId) =>
    Option.map(
      replayMember(world, personId),
      ({ ctx, name }): ReplayMention => ({ name, memberId: ctx.memberId }),
    ),
  );

export const sentMessage = (state: ReplayState, scriptMessageId: string) =>
  HashMap.get(state.messages, scriptMessageId).pipe(
    Option.filter(() => !HashSet.has(state.deleted, scriptMessageId)),
  );

export const conversationPost = (state: ReplayState, key: string) =>
  HashMap.get(state.conversations, key);

export const noteSkipped = (step: ReplayStepContext, reason: string) =>
  Ref.update(step.state, (state) => ({ ...state, skipped: Array.append(state.skipped, reason) }));

export const noteConversation = (step: ReplayStepContext, key: string, postId: string) =>
  Ref.update(step.state, (state) => ({
    ...state,
    conversations: HashMap.set(state.conversations, key, postId),
  }));

export const currentPostId = Effect.fn("chatReplay.currentPostId")(function* (commentId: string) {
  const db = yield* PrismaService;

  const row = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: commentId },
    select: { postId: true },
  });

  return Option.flatMap(Option.fromNullable(row), ({ postId }) => Option.fromNullable(postId));
});
