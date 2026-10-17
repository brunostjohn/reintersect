import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import {
  ALL_HANDS_TEAM_ID,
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
import { Array, Effect, Layer, Option } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { buildAssetDocument } from "#assets/assetDocument";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import {
  decodeIndexedSearchHits,
  makeSearchResultHydrator,
} from "#services/reintersectSearch/results";
import { searchResultId } from "#testFixtures/searchResults";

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
      head: { create: { createdAt: new Date() } },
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

interface PartHit {
  readonly fileUploadId: string;
  readonly kind: string;
  readonly label: string;
  readonly number: number;
  readonly text: string;
  readonly startMs?: number;
}

const partHit = ({ fileUploadId, kind, label, number, startMs, text }: PartHit) => ({
  fileUploadId,
  id: `${fileUploadId}_${number - 1}`,
  kind,
  label,
  number,
  ...(startMs !== undefined && { startMs }),
  _federation: { indexUid: "assetParts", queriesPosition: 1, weightedRankingScore: 0.95 },
  _formatted: { text },
});

const indexedHits = Effect.fn("test.indexedHits")(function* (
  parts: ReadonlyArray<ReturnType<typeof partHit>>,
) {
  const meilisearch = yield* MeilisearchTest;

  const assets = yield* meilisearch.getAssets;

  return yield* decodeIndexedSearchHits([
    ...parts,
    ...Array.map(assets.added, (document) => ({
      ...document,
      _federation: { indexUid: "assets", queriesPosition: 0, weightedRankingScore: 0.9 },
      _formatted: { caption: document.caption, extractedText: document.extractedText },
    })),
  ]);
});

const searchAs = Effect.fn("test.searchAs")(function* (
  subject: typeof brunoContext,
  parts: ReadonlyArray<ReturnType<typeof partHit>> = [],
) {
  const db = yield* PrismaService;

  const hits = yield* indexedHits(parts);
  const circles = yield* db.team.findMany({
    where: activeCircleWhere(subject),
    select: { id: true, description: true, emoji: true, name: true, slug: true },
  });

  return yield* makeSearchResultHydrator(db)({ appInstalls: [], circles, hits, subject });
});

const inCircleAudience = (allowedCircleIds: ReadonlyArray<string>) =>
  Effect.provideService(
    ToolAudience,
    Audience.Circle({
      allowedCircleIds,
      circleId: CIRCLE.id,
      sourcePostId: POST_ID,
      sourceReplyId: Option.none(),
    }),
  );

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
            url: `${appUrl}/circles/file-search/conversation/${POST_ID}#asset-${POST_FILE_ID}`,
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
            url: `${appUrl}/agents/${conversationId}#asset-${AGENT_FILE_ID}`,
          },
        ]);
        expect(Array.map(sharedMember, searchResultId)).toEqual([AGENT_FILE_ID]);
        expect(outsider).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );

  it.effect(
    "names the best matching part once per file and deep-links its page",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedFiles;

        const results = yield* searchAs(brunoContext, [
          partHit({
            fileUploadId: AGENT_FILE_ID,
            kind: "section",
            label: "Pricing",
            number: 2,
            text: "Pricing tiers for the launch",
          }),
          partHit({
            fileUploadId: POST_FILE_ID,
            kind: "page",
            label: "Page 3",
            number: 3,
            text: "Timeline milestones on page three",
          }),
          partHit({
            fileUploadId: POST_FILE_ID,
            kind: "page",
            label: "Page 7",
            number: 7,
            text: "A weaker match",
          }),
        ]);

        expect(Array.map(results, searchResultId)).toEqual([AGENT_FILE_ID, POST_FILE_ID]);
        expect(results).toEqual([
          expect.objectContaining({
            part: {
              excerpt: "Pricing tiers for the launch",
              kind: "section",
              label: "Pricing",
              number: 2,
            },
            url: `${appUrl}/agents/${conversationId}#asset-${AGENT_FILE_ID}`,
          }),
          expect.objectContaining({
            excerpt: CAPTION,
            part: {
              excerpt: "Timeline milestones on page three",
              kind: "page",
              label: "Page 3",
              number: 3,
            },
            url: `${appUrl}/circles/file-search/conversation/${POST_ID}#asset-${POST_FILE_ID}-p3`,
          }),
        ]);
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );

  it.effect(
    "deep-links a transcript segment hit to its video moment",
    () =>
      Effect.gen(function* () {
        yield* seedFiles;

        const [result] = yield* searchAs(brunoContext, [
          partHit({
            fileUploadId: POST_FILE_ID,
            kind: "segment",
            label: "1:15",
            number: 2,
            startMs: 75_400,
            text: "Then we walk through the launch timeline",
          }),
        ]);

        expect(result).toMatchObject({
          part: { kind: "segment", label: "1:15", number: 2, startMs: 75_400 },
          url: `${appUrl}/circles/file-search/conversation/${POST_ID}?video=${POST_FILE_ID}&t=75`,
        });
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );

  it.effect(
    "drops hydrated files outside the circle audience even when the member can open them",
    () =>
      Effect.gen(function* () {
        yield* seedFiles;

        const asCaller = yield* searchAs(brunoContext).pipe(
          Effect.provideService(ToolAudience, Audience.Caller()),
        );
        const inCircle = yield* searchAs(brunoContext).pipe(inCircleAudience([CIRCLE.id]));
        const elsewhere = yield* searchAs(brunoContext).pipe(inCircleAudience([ALL_HANDS_TEAM_ID]));

        expect(Array.map(asCaller, searchResultId)).toEqual([POST_FILE_ID, AGENT_FILE_ID]);
        expect(Array.map(inCircle, searchResultId)).toEqual([POST_FILE_ID]);
        expect(elsewhere).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );
});
