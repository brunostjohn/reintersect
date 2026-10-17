import type { WorkspaceRows } from "./workspace";
import { insertTranscriptRows } from "@reintersect/database/agentTranscript/prisma";
import { PrismaClientService, PrismaService } from "@reintersect/database/effect";
import { Array, Effect, Order } from "effect";

const CHUNK_SIZE = 1000;

const inChunks = <A, E>(
  rows: ReadonlyArray<A>,
  write: (chunk: Array<A>) => Effect.Effect<unknown, E>,
) =>
  Effect.forEach(Array.chunksOf(rows, CHUNK_SIZE), (chunk) => write([...chunk]), { discard: true });

const byCreatedAt = Order.mapInput(
  Order.Date,
  ({ createdAt }: { readonly createdAt: Date }) => createdAt,
);

const writePeopleAndCircles = Effect.fn("seed.realistic.writePeopleAndCircles")(function* (
  rows: WorkspaceRows,
) {
  const db = yield* PrismaService;

  yield* db.user.createMany({ data: [...rows.people.users], skipDuplicates: true });
  yield* db.member.createMany({ data: [...rows.people.members], skipDuplicates: true });
  yield* db.actor.createMany({ data: [...rows.people.actors], skipDuplicates: true });
  yield* db.team.createMany({ data: [...rows.teams] });
  yield* db.teamHead.createMany({ data: [...rows.teamHeads] });
  yield* db.teamMember.createMany({ data: [...rows.teamMembers] });
  yield* db.teamMemberReadState.createMany({ data: [...rows.teamMemberReadStates] });
  yield* db.circleStatus.createMany({ data: [...rows.circleStatuses] });
});

const writeConversations = Effect.fn("seed.realistic.writeConversations")(function* (
  rows: WorkspaceRows,
) {
  const db = yield* PrismaService;

  yield* inChunks(rows.posts, (data) => db.teamMessageBoardPost.createMany({ data }));
  yield* inChunks(rows.postCounts, (data) => db.teamMessageBoardPostCounts.createMany({ data }));
  yield* inChunks(Array.sort(rows.comments, byCreatedAt), (data) =>
    db.teamMessageBoardPostComment.createMany({ data }),
  );
  yield* inChunks(
    Array.filter(rows.entries, ({ kind }) => kind === "message"),
    (data) => db.circleStreamEntry.createMany({ data }),
  );
  yield* inChunks(rows.activities, (data) => db.teamMessageBoardActivity.createMany({ data }));
  yield* inChunks(rows.feedEvents, (data) => db.teamMessageBoardEvent.createMany({ data }));
  yield* inChunks(rows.uploads, (data) => db.fileUpload.createMany({ data }));
  yield* inChunks(rows.cards, (data) => db.conversationCard.createMany({ data }));
  yield* inChunks(rows.conversationMembers, (data) => db.conversationMember.createMany({ data }));
  yield* inChunks(rows.statusChanges, (data) => db.conversationStatusChange.createMany({ data }));
  yield* inChunks(rows.reactions, (data) =>
    db.teamMessageBoardPostCommentReaction.createMany({ data }),
  );
  yield* inChunks(rows.dismissals, (data) =>
    db.memberConversationNudgeDismissal.createMany({ data, skipDuplicates: true }),
  );
});

const writeDecisionsAndCalls = Effect.fn("seed.realistic.writeDecisionsAndCalls")(function* (
  rows: WorkspaceRows,
) {
  const db = yield* PrismaService;

  yield* inChunks(rows.decisionRuns, (data) =>
    db.teamMessageBoardPostDecisionRun.createMany({ data }),
  );
  yield* inChunks(rows.decisions, (data) => db.teamMessageBoardPostDecision.createMany({ data }));
  yield* inChunks(rows.decisionParticipants, (data) =>
    db.teamMessageBoardPostDecisionParticipant.createMany({ data }),
  );
  yield* Effect.forEach(
    rows.decisionLinks,
    ({ postId, currentDecisionId, latestDecisionRunId }) =>
      db.teamMessageBoardPost.update({
        where: { id: postId },
        data: { currentDecisionId, latestDecisionRunId },
      }),
    { discard: true },
  );
  yield* inChunks(rows.calls, (data) => db.call.createMany({ data }));
  yield* inChunks(rows.callParticipants, (data) => db.callParticipant.createMany({ data }));
  yield* inChunks(
    Array.filter(rows.entries, ({ kind }) => kind === "call"),
    (data) => db.circleStreamEntry.createMany({ data }),
  );
  yield* inChunks(rows.proactive, (data) => db.proactiveMessage.createMany({ data }));
});

const writeAgentChats = Effect.fn("seed.realistic.writeAgentChats")(function* (
  rows: WorkspaceRows,
) {
  const db = yield* PrismaService;
  const client = yield* PrismaClientService;

  const chats = rows.agentChats;

  yield* inChunks(
    Array.map(chats, ({ conversation }) => conversation),
    (data) => db.memberAgentConversation.createMany({ data }),
  );
  yield* inChunks(
    Array.map(chats, ({ state }) => state),
    (data) => db.memberAgentConversationState.createMany({ data }),
  );
  yield* inChunks(
    Array.flatMap(chats, ({ users }) => users),
    (data) => db.memberAgentConversationUserMessage.createMany({ data }),
  );
  yield* inChunks(
    Array.flatMap(chats, ({ assistants }) => assistants),
    (data) => db.memberAgentConversationAssistantMessage.createMany({ data }),
  );
  yield* inChunks(
    Array.flatMap(chats, ({ events }) => events),
    (data) => db.memberAgentConversationEvent.createMany({ data }),
  );
  yield* Effect.forEach(
    Array.chunksOf(
      Array.flatMap(chats, ({ transcripts }) => transcripts),
      50,
    ),
    (chunk) => Effect.promise(() => insertTranscriptRows({ tx: client, rows: chunk })),
    { discard: true },
  );
  yield* inChunks(
    Array.map(chats, ({ participant }) => participant),
    (data) => db.memberAgentConversationParticipant.createMany({ data }),
  );
  yield* inChunks(
    Array.map(chats, ({ read }) => read),
    (data) => db.memberAgentConversationRead.createMany({ data }),
  );
  yield* inChunks(Array.getSomes(Array.map(chats, ({ share }) => share)), (data) =>
    db.sharedCircleToMemberAgentConversation.createMany({ data }),
  );
});

const writeDirectMessages = Effect.fn("seed.realistic.writeDirectMessages")(function* (
  rows: WorkspaceRows,
) {
  const db = yield* PrismaService;

  yield* inChunks(rows.directMessages, (data) => db.memberChatMessage.createMany({ data }));
  yield* inChunks(rows.directConversations, (data) =>
    db.memberChatConversation.createMany({ data }),
  );
});

export const writeWorkspace = Effect.fn("seed.realistic.write")(function* (rows: WorkspaceRows) {
  const db = yield* PrismaService;

  yield* writePeopleAndCircles(rows);
  yield* writeConversations(rows);
  yield* writeDecisionsAndCalls(rows);
  yield* writeAgentChats(rows);
  yield* inChunks(rows.events, (data) => db.teamMessageBoardPostEvent.createMany({ data }));
  yield* writeDirectMessages(rows);
});
