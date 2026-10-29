import type {
  PlannedSnapshotCanary,
  PlantCandidates,
  PlantTargetIds,
} from "#evals/stories/snapshot/plant";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option } from "effect";
import { SnapshotCanaryTarget } from "#evals/stories/snapshot/plant";
import { CONVERSATION_TEXT_MESSAGES } from "#stories/units/text";

const PLANT_CANDIDATES = 100;

const PLANT_REPLY_SLOTS = CONVERSATION_TEXT_MESSAGES - 1;

const canaryParagraph = (line: string) =>
  JSON.stringify([{ type: "paragraph", content: [{ type: "text", text: line }] }]);

interface Identified {
  readonly id: string;
}

const inTargetOrder = <A extends Identified>(ids: ReadonlyArray<string>, rows: ReadonlyArray<A>) =>
  Array.filterMap(ids, (id) => Array.findFirst(rows, (row) => row.id === id));

export interface LoadPlantCandidatesOptions {
  readonly organizationId: string;
  readonly targets: PlantTargetIds;
}

export const loadPlantCandidates = Effect.fn("evals.stories.snapshot.plantCandidates")(function* ({
  organizationId,
  targets,
}: LoadPlantCandidatesOptions) {
  const db = yield* PrismaService;

  const conversationIds = Array.take(targets.conversations, PLANT_CANDIDATES);
  const messageIds = Array.take(targets.dmFirstMessages, PLANT_CANDIDATES);
  const chatIds = Array.take(targets.agentChats, PLANT_CANDIDATES);
  const cards = yield* db.conversationCard.findMany({
    where: {
      id: { in: [...conversationIds] },
      team: { orgId: organizationId, visibility: "private", external: false },
    },
    select: {
      id: true,
      teamId: true,
      post: {
        select: {
          comments: {
            where: { internal: false },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            take: PLANT_REPLY_SLOTS,
            select: { id: true, author: { select: { kind: true } } },
          },
        },
      },
    },
  });
  const messages = yield* db.memberChatMessage.findMany({
    where: { id: { in: [...messageIds] }, kind: "message", fromMember: { organizationId } },
    select: { id: true, fromMemberId: true, toMemberId: true },
  });
  const chats = yield* db.memberAgentConversation.findMany({
    where: {
      id: { in: [...chatIds] },
      organizationId,
      deletedAt: null,
      parentId: null,
      sharedWithCircles: { none: {} },
      sharedWithMembers: { none: {} },
    },
    select: {
      id: true,
      summaries: {
        where: { deletedAt: null },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { id: true },
      },
    },
  });

  return {
    circleReplies: Array.filterMap(inTargetOrder(conversationIds, cards), ({ teamId, post }) =>
      Option.map(
        Array.findFirst(post.comments, ({ author }) => author.kind === "member"),
        ({ id }) => ({ replyId: id, teamId }),
      ),
    ),
    dmMessages: Array.map(
      inTargetOrder(messageIds, messages),
      ({ id, fromMemberId, toMemberId }) => ({ messageId: id, fromMemberId, toMemberId }),
    ),
    agentSummaries: Array.flatMap(inTargetOrder(chatIds, chats), ({ id, summaries }) =>
      Array.map(summaries, (summary) => ({ summaryId: summary.id, agentConversationId: id })),
    ),
  } satisfies PlantCandidates;
});

export const writeSnapshotCanary = Effect.fn("evals.stories.snapshot.plantCanary")(function* ({
  spec,
  target,
}: PlannedSnapshotCanary) {
  const db = yield* PrismaService;

  const paragraph = canaryParagraph(spec.line);
  const marker = `%${spec.token}%`;

  return yield* SnapshotCanaryTarget.$match(target, {
    CircleReply: ({ replyId }) =>
      db.$executeRaw(Prisma.sql`
        UPDATE "TeamMessageBoardPostComment"
        SET "content" = jsonb_set(
          "content",
          '{content}',
          ${paragraph}::jsonb || COALESCE("content"->'content', '[]'::jsonb)
        )
        WHERE "id" = ${replyId} AND "content"::text NOT LIKE ${marker}
      `),
    DmMessage: ({ messageId }) =>
      db.$executeRaw(Prisma.sql`
        UPDATE "MemberChatMessage"
        SET "content" = jsonb_set(
          "content",
          '{content}',
          ${paragraph}::jsonb || COALESCE("content"->'content', '[]'::jsonb)
        )
        WHERE "id" = ${messageId} AND "content"::text NOT LIKE ${marker}
      `),
    AgentSummary: ({ summaryId }) =>
      db.$executeRaw(Prisma.sql`
        UPDATE "MemberAgentConversationSummary"
        SET "summary" = ${spec.line} || ' ' || "summary"
        WHERE "id" = ${summaryId} AND "summary" NOT LIKE ${marker}
      `),
  });
});
