import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  emptyContent,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect } from "effect";

export const SLACK_MEMORY_IMPORT_ID = "slack-import-memory";
export const SLACK_MEMORY_POST_ID = "slack-import-memory-post";

interface ArchiveRowOptions {
  readonly authorId: string;
  readonly channel: string;
  readonly createdAt: string;
  readonly id: string;
  readonly kind?: "message" | "threadParent" | "threadReply";
  readonly outsideWindow?: boolean;
  readonly plainText: string;
  readonly postId?: string;
  readonly promotedAt?: Date;
  readonly sourceThreadId?: string;
}

const archiveRow = (options: ArchiveRowOptions) => {
  const createdAt = new Date(options.createdAt);

  return {
    id: options.id,
    organizationId: REINTERSECT_ORG_ID,
    importId: SLACK_MEMORY_IMPORT_ID,
    teamId: BRUNO_TEAM_ID,
    sourceChannelId: options.channel,
    provider: "slack" as const,
    sourceChannelName: options.channel.toLowerCase(),
    sourceMessageId: `${createdAt.getTime() / 1000}.000100`,
    sourceThreadId: options.sourceThreadId ?? null,
    kind: options.kind ?? "message",
    authorId: options.authorId,
    plainText: options.plainText,
    outsideWindow: options.outsideWindow ?? false,
    postId: options.postId ?? null,
    promotedAt: options.promotedAt ?? null,
    createdAt,
  };
};

const PARENT_AT = "2026-09-10T10:00:00.000Z";
const PARENT_TS = `${new Date(PARENT_AT).getTime() / 1000}.000100`;

export const seedSlackMemoryArchive = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: SLACK_MEMORY_IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      status: "completed",
      messagesStatus: "completed",
      filesStatus: "completed",
      memoryStatus: "queued",
    },
  });
  yield* db.chatImportPerson.createMany({
    data: [
      {
        id: "memory-person-bruno",
        importId: SLACK_MEMORY_IMPORT_ID,
        sourceUserId: "U_BRUNO",
        displayName: "bruno",
        matchedMemberId: BRUNO_MEMBER_ID,
      },
      {
        id: "memory-person-kai",
        importId: SLACK_MEMORY_IMPORT_ID,
        sourceUserId: "U_KAI",
        displayName: "Kai",
        tz: "Europe/Dublin",
      },
      {
        id: "memory-person-bot",
        importId: SLACK_MEMORY_IMPORT_ID,
        sourceUserId: "B_DEPLOY",
        displayName: "deploybot",
        isBot: true,
      },
    ],
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: SLACK_MEMORY_POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: emptyContent,
      teamId: BRUNO_TEAM_ID,
      title: emptyContent,
    },
  });
  yield* db.chatArchiveMessage.createMany({
    data: [
      archiveRow({
        id: "sam_ops_1",
        authorId: "memory-person-kai",
        channel: "C_OPS",
        createdAt: "2026-09-10T09:00:00.000Z",
        plainText: "The staging database moves to the new cluster on Friday.",
      }),
      archiveRow({
        id: "sam_ops_2",
        authorId: "memory-person-bruno",
        channel: "C_OPS",
        createdAt: "2026-09-10T09:05:00.000Z",
        plainText: "Then I will freeze migrations from Thursday night.",
      }),
      archiveRow({
        id: "sam_ops_3",
        authorId: "memory-person-kai",
        channel: "C_OPS",
        createdAt: "2026-09-10T09:10:00.000Z",
        plainText: "Works for me.",
      }),
      archiveRow({
        id: "sam_ops_bot",
        authorId: "memory-person-bot",
        channel: "C_OPS",
        createdAt: "2026-09-10T09:15:00.000Z",
        plainText: "Deploy 412 finished.",
      }),
      archiveRow({
        id: "sam_ops_outside",
        authorId: "memory-person-kai",
        channel: "C_OPS",
        createdAt: "2026-09-10T09:20:00.000Z",
        outsideWindow: true,
        plainText: "Context from before the window.",
      }),
      archiveRow({
        id: "sam_ops_parent",
        authorId: "memory-person-kai",
        channel: "C_OPS",
        createdAt: PARENT_AT,
        kind: "threadParent",
        plainText: "Who owns the on-call rota?",
        postId: SLACK_MEMORY_POST_ID,
        promotedAt: new Date(PARENT_AT),
        sourceThreadId: PARENT_TS,
      }),
      archiveRow({
        id: "sam_ops_reply",
        authorId: "memory-person-bruno",
        channel: "C_OPS",
        createdAt: "2026-09-10T10:05:00.000Z",
        kind: "threadReply",
        plainText: "I do until October.",
        sourceThreadId: PARENT_TS,
      }),
      archiveRow({
        id: "sam_ops_next_1",
        authorId: "memory-person-kai",
        channel: "C_OPS",
        createdAt: "2026-09-11T09:00:00.000Z",
        plainText: "Morning.",
      }),
      archiveRow({
        id: "sam_ops_next_2",
        authorId: "memory-person-bruno",
        channel: "C_OPS",
        createdAt: "2026-09-11T09:01:00.000Z",
        plainText: "Morning!",
      }),
      archiveRow({
        id: "sam_random_1",
        authorId: "memory-person-kai",
        channel: "C_RANDOM",
        createdAt: "2026-09-12T15:00:00.000Z",
        plainText: "The offsite is in Lisbon this year.",
      }),
      archiveRow({
        id: "sam_random_2",
        authorId: "memory-person-bruno",
        channel: "C_RANDOM",
        createdAt: "2026-09-12T15:02:00.000Z",
        plainText: "Booking flights for the second week of November.",
      }),
      archiveRow({
        id: "sam_random_3",
        authorId: "memory-person-kai",
        channel: "C_RANDOM",
        createdAt: "2026-09-12T15:04:00.000Z",
        plainText: "Same.",
      }),
    ],
  });
});

export const seedSlackMemoryChannels = (privateChannelIds: ReadonlyArray<string>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImportChannel.createMany({
      data: Array.map(["C_OPS", "C_RANDOM"], (sourceChannelId) => ({
        importId: SLACK_MEMORY_IMPORT_ID,
        sourceChannelId,
        name: sourceChannelId.toLowerCase(),
        isPrivate: Array.contains(privateChannelIds, sourceChannelId),
      })),
    }),
  );
