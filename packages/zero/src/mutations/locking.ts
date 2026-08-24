import { conversationPairLockMemberId } from "@reintersect/database/locking";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect } from "effect";

interface ConversationPairOptions {
  fromMemberId: string;
  toMemberId: string;
}

export const lockTeamRow = Effect.fn("locking.lockTeamRow.client")(function* (teamId: string) {
  const tx = yield* TransactionService;

  yield* tx.mutate.team.update({ id: teamId });
});

export const lockMemberRow = Effect.fn("locking.lockMemberRow.client")(function* (
  memberId: string,
) {
  const tx = yield* TransactionService;

  yield* tx.mutate.member.update({ id: memberId });
});

export const lockTeamMemberRow = Effect.fn("locking.lockTeamMemberRow.client")(function* (
  teamMemberId: string,
) {
  const tx = yield* TransactionService;

  yield* tx.mutate.teamMember.update({ id: teamMemberId });
});

export const lockPostRow = Effect.fn("locking.lockPostRow.client")(function* (postId: string) {
  const tx = yield* TransactionService;

  yield* tx.mutate.teamMessageBoardPost.update({ id: postId });
});

export const lockConversationPair = Effect.fn("locking.lockConversationPair.client")(function* ({
  fromMemberId,
  toMemberId,
}: ConversationPairOptions) {
  const tx = yield* TransactionService;

  const lockMemberId = conversationPairLockMemberId(fromMemberId, toMemberId);

  yield* tx.mutate.member.update({ id: lockMemberId });
});
