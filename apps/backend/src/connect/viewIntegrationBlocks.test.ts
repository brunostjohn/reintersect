import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database/seedIds";
import { viewAssetPath } from "@reintersect/effect/utils";
import { Effect, HashMap, Layer, Option } from "effect";
import { createFileUpload, createServerTestLayer } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedHostCircle } from "./testFixtures";
import { loadViewConversation } from "./view";
import { loadVisibleBlockFiles } from "./viewBlockFiles";
import {
  BLOCK_SUMMARY,
  locateBlockImage,
  seedViewBlock,
  seedViewBlockApp,
  seedViewBlockMirror,
  viewBlockNode,
  viewBlockTree,
} from "./viewIntegrationBlockFixtures";
import { loadViewReplies } from "./viewReplies";
import { minutesAfterBase, seedConnection, seedPost, seedReply } from "./viewTestFixtures";
import { ViewWindowRequest } from "./viewWindow";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const documentOf = (...content: ReadonlyArray<object>) => ({ type: "doc", content: [...content] });

const seedTallies = (blockId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.integrationBlockTally.createMany({
      data: [
        {
          blockId,
          input: "vote",
          value: "go",
          count: 2,
          voters: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
        },
        { blockId, input: "mood", value: "tense", count: 1, voters: [] },
      ],
    }),
  );

const seedSharedBlock = Effect.gen(function* () {
  const link = yield* seedConnection;
  const app = yield* seedViewBlockApp(link.teamId);

  const blockId = createId();
  const image = yield* createFileUpload({ fileName: "chart.png", mimeType: "image/png" });
  const post = yield* seedPost({
    teamId: link.teamId,
    authorId: BRUNO_MEMBER_ID,
    title: "Ship web",
    createdAt: minutesAfterBase(1),
    content: documentOf(viewBlockNode(app, blockId)),
  });

  yield* seedViewBlock({
    app,
    id: blockId,
    teamId: link.teamId,
    postId: post.id,
    tree: viewBlockTree(image.id),
  });
  yield* locateBlockImage({ fileId: image.id, blockId });
  yield* seedTallies(blockId);

  return { ...link, app, blockId, image, post };
});

describe("connect read-only view integration blocks", () => {
  it.effect("lists the shown tree, counts and keyed images of a block in the conversation", () =>
    Effect.gen(function* () {
      const { connectionId, key, linkNonce, app, blockId, image, post } = yield* seedSharedBlock;

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const block = conversation.resources.integrationBlocks[blockId];
      const tree = JSON.stringify(block?.tree);

      expect(conversation.content.content).toStrictEqual([viewBlockNode(app, blockId)]);
      expect(block).toMatchObject({
        app: { id: app.appId, name: "Acme Deploys", system: false },
        summary: BLOCK_SUMMARY,
        revision: 3,
        final: false,
        tallies: [{ input: "vote", value: "go", count: 2 }],
        assets: { [image.id]: viewAssetPath({ connectionId, linkNonce, fileId: image.id }) },
      });
      expect(tree).not.toContain("uiAudienceSlot");
      expect(tree).not.toMatch(/"ref"/u);
      expect(tree).not.toContain("Acquisition shortlist");
      expect(tree).toContain("Open in Vercel");
      expect(JSON.stringify(block)).not.toContain(BRUNO_MEMBER_ID);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("flags a block Reintersect's agent made, so the viewer drops its attribution", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, app, blockId, post } = yield* seedSharedBlock;

      yield* db.app.update({ where: { id: app.appId }, data: { system: true } });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });

      expect(conversation.resources.integrationBlocks[blockId]?.app.system).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("lists a block on a reply with the reply page", () =>
    Effect.gen(function* () {
      const { connectionId, key, teamId, app, post } = yield* seedSharedBlock;

      const blockId = createId();
      const reply = yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Vote here",
        content: documentOf(viewBlockNode(app, blockId)),
      });

      yield* seedViewBlock({
        app,
        id: blockId,
        teamId,
        postId: post.id,
        commentId: reply.id,
        tree: viewBlockTree("asset_missing"),
      });

      const replies = yield* loadViewReplies({
        connectionId,
        key,
        postId: post.id,
        request: ViewWindowRequest.Head(),
        limit: 10,
      });

      expect(replies.resources.integrationBlocks[blockId]).toMatchObject({
        summary: BLOCK_SUMMARY,
        tallies: [],
        assets: {},
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves out removed blocks and blocks another conversation holds", () =>
    Effect.gen(function* () {
      const { connectionId, key, teamId, app, blockId } = yield* seedSharedBlock;

      const removedId = createId();
      const borrowed = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Borrowed",
        createdAt: minutesAfterBase(3),
        content: documentOf(viewBlockNode(app, blockId), viewBlockNode(app, removedId)),
      });

      yield* seedViewBlock({
        app,
        id: removedId,
        teamId,
        postId: borrowed.id,
        tree: viewBlockTree("asset_missing"),
        removed: true,
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: borrowed.id });

      expect(conversation.resources.integrationBlocks).toStrictEqual({});
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("connect read-only view block snapshots and icons", () => {
  it.effect("shows the app icon on the CDN and another workspace's snapshot with its images", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, linkNonce, teamId, app, blockId, post } = yield* seedSharedBlock;
      const team = yield* db.team.findUniqueOrThrow({
        where: { id: teamId },
        select: { orgId: true },
      });
      const mirrorId = `mirror_${createId()}`;
      const image = yield* createFileUpload({ fileName: "canary.png", mimeType: "image/png" });
      const copy = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "From Rocicorp",
        createdAt: minutesAfterBase(5),
        content: documentOf(viewBlockNode(app, mirrorId)),
      });

      yield* db.app.update({ where: { id: app.appId }, data: { iconAssetId: "apps/acme.png" } });
      yield* seedViewBlockMirror({
        id: mirrorId,
        teamId,
        postId: copy.id,
        tree: viewBlockTree(image.id),
      });
      yield* locateBlockImage({
        fileId: image.id,
        blockId: mirrorId,
        uploadLocation: "IntegrationBlockMirror",
      });

      const origin = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const mirrored = yield* loadViewConversation({ connectionId, key, postId: copy.id });
      const files = yield* loadVisibleBlockFiles({
        visibility: { teamId, until: Option.none(), publicPostId: Option.none() },
        orgId: team.orgId,
        fileIds: [image.id],
      });

      expect(origin.resources.integrationBlocks[blockId]?.app).toMatchObject({
        name: "Acme Deploys",
        iconUrl: expect.stringContaining("apps/acme.png"),
        workspaceName: null,
      });
      expect(mirrored.resources.integrationBlocks[mirrorId]).toMatchObject({
        app: {
          id: "app_rocicorp_deploys",
          name: "Rocicorp Deploys",
          iconUrl: expect.stringContaining("apps/rocicorp.png"),
          workspaceName: "Rocicorp",
          system: false,
        },
        revision: 5,
        tallies: [],
        assets: { [image.id]: viewAssetPath({ connectionId, linkNonce, fileId: image.id }) },
      });
      expect(Option.isSome(HashMap.get(files, image.id))).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("flags another workspace's snapshot of a block Reintersect's agent made", () =>
    Effect.gen(function* () {
      const { connectionId, key, teamId, app } = yield* seedSharedBlock;
      const mirrorId = `mirror_${createId()}`;
      const copy = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "From Rocicorp",
        createdAt: minutesAfterBase(5),
        content: documentOf(viewBlockNode(app, mirrorId)),
      });

      yield* seedViewBlockMirror({
        id: mirrorId,
        teamId,
        postId: copy.id,
        tree: viewBlockTree(createId()),
        appSystem: true,
      });

      const mirrored = yield* loadViewConversation({ connectionId, key, postId: copy.id });

      expect(mirrored.resources.integrationBlocks[mirrorId]?.app).toMatchObject({
        workspaceName: "Rocicorp",
        system: true,
      });
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("connect read-only view block images", () => {
  it.effect("finds an image the block's shown tree uses", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, image, post } = yield* seedSharedBlock;
      const team = yield* db.team.findUniqueOrThrow({
        where: { id: teamId },
        select: { orgId: true },
      });
      const files = yield* loadVisibleBlockFiles({
        visibility: { teamId, until: Option.none(), publicPostId: Option.none() },
        orgId: team.orgId,
        fileIds: [image.id],
      });

      expect(
        Option.map(HashMap.get(files, image.id), ({ location }) => location.postId),
      ).toStrictEqual(Option.some(post.id));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("hides images of private circles, of other blocks and of restricted slots", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, app, blockId } = yield* seedSharedBlock;
      const team = yield* db.team.findUniqueOrThrow({
        where: { id: teamId },
        select: { orgId: true },
      });
      const slotOnly = yield* createFileUpload({ fileName: "slot.png", mimeType: "image/png" });
      const privateImage = yield* createFileUpload({
        fileName: "private.png",
        mimeType: "image/png",
      });
      const privateCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privateBlockId = createId();
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Acquisition shortlist",
        createdAt: minutesAfterBase(4),
        content: documentOf(viewBlockNode(app, privateBlockId)),
      });

      yield* seedViewBlock({
        app,
        id: privateBlockId,
        teamId: privateCircleId,
        postId: privatePost.id,
        tree: viewBlockTree(privateImage.id),
      });
      yield* locateBlockImage({ fileId: privateImage.id, blockId: privateBlockId });
      yield* locateBlockImage({ fileId: slotOnly.id, blockId });

      const files = yield* loadVisibleBlockFiles({
        visibility: { teamId, until: Option.none(), publicPostId: Option.none() },
        orgId: team.orgId,
        fileIds: [slotOnly.id, privateImage.id],
      });

      expect(HashMap.size(files)).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );
});
