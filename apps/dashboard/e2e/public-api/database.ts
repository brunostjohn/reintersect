import type { PublicApiGraph } from "$e2e/public-api/types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaClient,
  PrismaClientService,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Clock, ConfigProvider, Effect, Layer } from "effect";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set — is playwright.config.ts loaded?");
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prismaLayer = PrismaService.Default.pipe(
  Layer.provide(Layer.succeed(PrismaClientService, new PrismaClient({ adapter }))),
);
const cleanupLayer = Layer.mergeAll(prismaLayer, S3Service.Default);
const cleanupConfigProvider = ConfigProvider.fromMap(new Map([["APP_STAGE", "local-dev"]])).pipe(
  ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
);

const createGraph = Effect.gen(function* () {
  const db = yield* PrismaService;
  const now = yield* Clock.currentTimeMillis;

  const token = createId();
  const circleId = createId();
  const circleSlug = `sdk-e2e-${token}`;
  const hiddenCircleId = createId();
  const hiddenCircleSlug = `sdk-e2e-hidden-${token}`;
  const conversationIds = [createId(), createId(), createId()] as const;
  const hiddenConversationId = createId();
  const hiddenReplyId = createId();
  const foreignReplyId = createId();

  yield* db.team.create({
    data: {
      createdAt: new Date(now),
      emoji: "🧪",
      head: { create: { createdAt: new Date(now) } },
      id: circleId,
      name: `SDK E2E ${token}`,
      description: "SDK integration testing and examples",
      orgId: REINTERSECT_ORG_ID,
      slug: circleSlug,
      teamMembers: {
        createMany: {
          data: [
            {
              memberId: BRUNO_MEMBER_ID,
              notificationMode: "relevant",
              role: "owner",
            },
            {
              memberId: FABIA_MEMBER_ID,
              notificationMode: "relevant",
              role: "member",
            },
          ],
        },
      },
      visibility: "private",
    },
  });
  yield* db.teamMessageBoardPost.createMany({
    data: Array.map(conversationIds, (id, index) => ({
      authorId: BRUNO_MEMBER_ID,
      content: textDocument(`Conversation ${index + 1} content`),
      createdAt: new Date(now - index * 1000),
      id,
      teamId: circleId,
      title: textDocument(`Conversation ${index + 1}`),
    })),
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      authorId: FABIA_MEMBER_ID,
      content: textDocument("Reply owned by another member"),
      id: foreignReplyId,
      postId: conversationIds[1],
    },
  });
  yield* db.team.create({
    data: {
      createdAt: new Date(now),
      emoji: "🔒",
      head: { create: { createdAt: new Date(now) } },
      id: hiddenCircleId,
      name: `Hidden SDK E2E ${token}`,
      orgId: REINTERSECT_ORG_ID,
      slug: hiddenCircleSlug,
      teamMembers: {
        create: {
          memberId: AUSTIN_MEMBER_ID,
          notificationMode: "relevant",
          role: "owner",
        },
      },
      visibility: "private",
    },
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      authorId: AUSTIN_MEMBER_ID,
      content: textDocument("Concealed conversation content"),
      id: hiddenConversationId,
      teamId: hiddenCircleId,
      title: textDocument("Concealed conversation"),
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      authorId: AUSTIN_MEMBER_ID,
      content: textDocument("Concealed reply"),
      id: hiddenReplyId,
      postId: hiddenConversationId,
    },
  });

  return {
    assetName: `sdk-e2e-${token}.txt`,
    circleId,
    circleSlug,
    conversationId: conversationIds[0],
    conversationIds,
    foreignReplyId,
    hiddenCircleId,
    hiddenCircleSlug,
    hiddenConversationId,
    hiddenReplyId,
    token,
  } satisfies PublicApiGraph;
});

const cleanupGraph = Effect.fn("publicApi.e2e.cleanupGraph")(function* (graph: PublicApiGraph) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;

  const uploads = yield* db.fileUpload.findMany({
    where: {
      bucket: "aphrodite",
      fileName: graph.assetName,
      memberId: BRUNO_MEMBER_ID,
    },
  });

  yield* Effect.forEach(uploads, (upload) => s3.deleteFile(upload.objectUrl, "aphrodite"), {
    concurrency: 4,
    discard: true,
  });
  yield* db.fileUpload.deleteMany({ where: { id: { in: Array.map(uploads, ({ id }) => id) } } });
  yield* db.team.deleteMany({ where: { id: { in: [graph.circleId, graph.hiddenCircleId] } } });
});

export const createPublicApiGraph = () =>
  createGraph.pipe(Effect.provide(prismaLayer), Effect.scoped, Effect.runPromise);

export const cleanupPublicApiGraph = (graph: PublicApiGraph) =>
  cleanupGraph(graph).pipe(
    Effect.provide(cleanupLayer),
    Effect.withConfigProvider(cleanupConfigProvider),
    Effect.scoped,
    Effect.runPromise,
  );
