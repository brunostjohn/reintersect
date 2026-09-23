import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  at,
  BRUNO_MEMBER_ID,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  REINTERSECT_ORG_ID,
  seedConversation,
} from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { buildAssetDocument } from "#assets/assetDocument";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import {
  decodeIndexedSearchHits,
  makeSearchResultHydrator,
} from "#services/reintersectSearch/results";

const austinContext = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};
const CIRCLE = {
  id: "file-search-circle",
  emoji: "📎",
  name: "File search",
  slug: "file-search",
};
const POST_ID = "file-search-post";
const POST_FILE_ID = "file-search-post-file";
const AGENT_FILE_ID = "file-search-agent-file";
const CAPTION = "Whiteboard sketch of the launch timeline";

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const createUpload = (id: string) => ({
  id,
  bucket: "attachments",
  fileName: `${id}.png`,
  fileSize: 24,
  memberId: BRUNO_MEMBER_ID,
  mimeType: "image/png",
  objectUrl: `${REINTERSECT_ORG_ID}/${id}.png`,
  status: "Uploaded" as const,
});

const seedFiles = Effect.gen(function* () {
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;

  yield* db.team.create({
    data: {
      ...CIRCLE,
      orgId: REINTERSECT_ORG_ID,
      teamMembers: { create: { memberId: BRUNO_MEMBER_ID, role: "owner" } },
    },
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: doc("Here is the timeline sketch."),
      teamId: CIRCLE.id,
      title: doc("Launch timeline"),
    },
  });
  const postFile = yield* db.fileUpload.create({
    data: { ...createUpload(POST_FILE_ID), locationId: POST_ID, uploadLocation: "Post" },
  });

  const conversationId = yield* seedConversation({
    lastMessageAt: at(1),
    memberId: BRUNO_MEMBER_ID,
  });
  yield* grantMemberShare({ conversationId, memberId: fabiaContext.memberId, permission: "read" });
  const agentFile = yield* db.fileUpload.create({
    data: { ...createUpload(AGENT_FILE_ID), agentAttachmentSource: "Picker", uploadLocation: null },
  });
  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: createId(),
      authorId: BRUNO_MEMBER_ID,
      content: doc("What does this sketch say?"),
      conversationId,
      attachments: { create: { fileUploadId: AGENT_FILE_ID, position: 0 } },
    },
  });

  const text = { caption: CAPTION, embeddingText: "", extractedText: "", ocrText: "" };
  yield* meilisearch.assets.addDocuments([
    buildAssetDocument({
      location: { orgId: REINTERSECT_ORG_ID, postId: POST_ID, source: "post", teamId: CIRCLE.id },
      text,
      thumbnailUrl: undefined,
      upload: postFile,
    }),
    buildAssetDocument({
      location: {
        conversationId,
        orgId: REINTERSECT_ORG_ID,
        ownerMemberId: BRUNO_MEMBER_ID,
        sharedWithCircles: [],
        sharedWithMembers: [fabiaContext.memberId],
        source: "agent_conversation",
      },
      text,
      thumbnailUrl: undefined,
      upload: agentFile,
    }),
  ]);

  return conversationId;
});

const indexedHits = Effect.gen(function* () {
  const meilisearch = yield* MeilisearchTest;

  const assets = yield* meilisearch.getAssets;

  return yield* decodeIndexedSearchHits(
    Array.map(assets.added, (document, queriesPosition) => ({
      ...document,
      _federation: { indexUid: "assets", queriesPosition, weightedRankingScore: 0.9 },
      _formatted: { caption: document.caption, extractedText: document.extractedText },
    })),
  );
});

const searchAs = Effect.fn("test.searchAs")(function* (subject: typeof brunoContext) {
  const db = yield* PrismaService;

  const hits = yield* indexedHits;
  const circles = yield* db.team.findMany({
    where: activeCircleWhere(subject),
    select: { id: true, description: true, emoji: true, name: true, slug: true },
  });

  return yield* makeSearchResultHydrator(db)({ circles, hits, subject });
});

describe("file search hydration", () => {
  it.effect(
    "shows circle and agent chat files only to members who can open their source",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedFiles;

        const owner = yield* searchAs(brunoContext);
        const sharedMember = yield* searchAs(fabiaContext);
        const outsider = yield* searchAs(austinContext);

        expect(owner).toEqual([
          {
            kind: "file",
            caption: CAPTION,
            circle: CIRCLE,
            conversationId: POST_ID,
            conversationTitle: "Launch timeline",
            excerpt: CAPTION,
            fileName: `${POST_FILE_ID}.png`,
            id: POST_FILE_ID,
            mediaCategory: "image",
            source: "post",
            url: `${appUrl}/circles/file-search/conversation/${POST_ID}`,
          },
          {
            kind: "file",
            caption: CAPTION,
            conversationId,
            conversationTitle: `Conversation ${conversationId}`,
            excerpt: CAPTION,
            fileName: `${AGENT_FILE_ID}.png`,
            id: AGENT_FILE_ID,
            mediaCategory: "image",
            source: "agent_conversation",
            url: `${appUrl}/agents/${conversationId}`,
          },
        ]);
        expect(Array.map(sharedMember, ({ id }) => id)).toEqual([AGENT_FILE_ID]);
        expect(outsider).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );
});
