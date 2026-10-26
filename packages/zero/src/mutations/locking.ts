import type { TableSchema } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import { conversationPairLockMemberId } from "@reintersect/database/locking";
import { TransactionService } from "@reintersect/effect/clientServices";
import { getMentionedPostIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, Order, pipe } from "effect";
import { builder } from "#builder";
import { inAccessibleTeamBySession, type SessionCtx } from "#helpers/index";
import { schema } from "#schema";

interface ConversationPairOptions {
  fromMemberId: string;
  toMemberId: string;
}

interface LockPostMentionParticipantsOptions {
  sourcePostId: string;
  content: JSONContent;
  ctx: SessionCtx;
}

type LockableTable =
  | "organization"
  | "member"
  | "team"
  | "teamMember"
  | "teamMessageBoardPost"
  | "memberAgentConversation"
  | "integrationBlock"
  | "teamHead"
  | "teamMessageBoardPostCounts"
  | "teamMemberReadState"
  | "memberAgentConversationState"
  | "callParticipant"
  | "voiceMemoSpeaker"
  | "activityItem";

const lockRow = Effect.fn("locking.lockRow")(function* (table: LockableTable, id: string) {
  const tx = yield* TransactionService;
  const tableSchema: TableSchema = schema.tables[table];

  yield* tx.lockForUpdate({ table: tableSchema.serverName ?? tableSchema.name, id });
});

export const lockOrganizationRow = Effect.fn("locking.lockOrganizationRow.client")(function* (
  orgId: string,
) {
  yield* lockRow("organization", orgId);
});

export const lockTeamRow = Effect.fn("locking.lockTeamRow.client")(function* (teamId: string) {
  yield* lockRow("team", teamId);
});

export const lockMemberRow = Effect.fn("locking.lockMemberRow.client")(function* (
  memberId: string,
) {
  yield* lockRow("member", memberId);
});

export const lockTeamMemberRow = Effect.fn("locking.lockTeamMemberRow.client")(function* (
  teamMemberId: string,
) {
  yield* lockRow("teamMember", teamMemberId);
});

export const lockPostRow = Effect.fn("locking.lockPostRow.client")(function* (postId: string) {
  yield* lockRow("teamMessageBoardPost", postId);
});

export const lockCallParticipantRow = Effect.fn("locking.lockCallParticipantRow.client")(function* (
  participantId: string,
) {
  yield* lockRow("callParticipant", participantId);
});

export const lockVoiceMemoSpeakerRow = Effect.fn("locking.lockVoiceMemoSpeakerRow.client")(
  function* (speakerId: string) {
    yield* lockRow("voiceMemoSpeaker", speakerId);
  },
);

export const lockIntegrationBlockRow = Effect.fn("locking.lockIntegrationBlockRow.client")(
  function* (blockId: string) {
    yield* lockRow("integrationBlock", blockId);
  },
);

export const lockAgentConversationRow = Effect.fn("locking.lockAgentConversationRow.client")(
  function* (conversationId: string) {
    yield* lockRow("memberAgentConversation", conversationId);
  },
);

export const lockTeamHeadRow = Effect.fn("locking.lockTeamHeadRow.client")(function* (
  teamId: string,
) {
  yield* lockRow("teamHead", teamId);
});

export const lockPostCountsRow = Effect.fn("locking.lockPostCountsRow.client")(function* (
  postId: string,
) {
  yield* lockRow("teamMessageBoardPostCounts", postId);
});

export const lockTeamMemberReadStateRow = Effect.fn("locking.lockTeamMemberReadStateRow.client")(
  function* (teamMemberId: string) {
    yield* lockRow("teamMemberReadState", teamMemberId);
  },
);

export const lockConversationStateRow = Effect.fn("locking.lockConversationStateRow.client")(
  function* (conversationId: string) {
    yield* lockRow("memberAgentConversationState", conversationId);
  },
);

export const lockPostMentionParticipants = Effect.fn("locking.lockPostMentionParticipants.client")(
  function* ({ sourcePostId, content, ctx }: LockPostMentionParticipantsOptions) {
    const tx = yield* TransactionService;

    const participantIds = pipe(
      getMentionedPostIds(content),
      Array.filter((id) => id !== sourcePostId),
      Array.prepend(sourcePostId),
      Array.sort(Order.string),
    );
    const accessiblePosts = yield* tx.run(
      inAccessibleTeamBySession(ctx)(
        builder.teamMessageBoardPost.where("id", "IN", participantIds),
      ),
    );
    const accessiblePostIds = pipe(
      accessiblePosts,
      Array.map(({ id }) => id),
      Array.sort(Order.string),
    );
    const accessibleTeamIds = pipe(
      accessiblePosts,
      Array.map(({ teamId }) => teamId),
      Array.sort(Order.string),
      Array.dedupe,
    );

    yield* pipe(
      accessiblePostIds,
      Array.findFirst((id) => id === sourcePostId),
    );
    yield* Effect.forEach(accessibleTeamIds, lockTeamRow, { discard: true });
    yield* Effect.forEach(accessiblePostIds, lockPostRow, { discard: true });
  },
);

export const lockActivityItemRow = Effect.fn("locking.lockActivityItemRow.client")(function* (
  activityItemId: string,
) {
  yield* lockRow("activityItem", activityItemId);
});

export const lockConversationPair = Effect.fn("locking.lockConversationPair.client")(function* ({
  fromMemberId,
  toMemberId,
}: ConversationPairOptions) {
  yield* lockRow("member", conversationPairLockMemberId(fromMemberId, toMemberId));
});
