import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { hasAccessToFile } from "@reintersect/effect/services";
import { seedIntegrationBlock, seedPost } from "@reintersect/zero/test";
import { Effect, Exit } from "effect";
import { createAllDbsLayer, createFileUpload } from "#__test__/index";

const TestLayer = createAllDbsLayer({ seed: true });

const blockImage = (blockId: string, memberId = BRUNO_MEMBER_ID) =>
  createFileUpload({
    fileName: "image.png",
    mimeType: "image/png",
    memberId,
    uploadLocation: "IntegrationBlock",
    locationId: blockId,
  });

const blockTree = (content: ReadonlyArray<unknown>) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Deploy" },
  content,
});

const imageNode = (assetId: string) => ({
  type: "uiImage",
  attrs: { assetId, aspect: "wide", size: "md" },
});

const showImages = (blockId: string, assetIds: ReadonlyArray<string>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.integrationBlock.update({
      where: { id: blockId },
      data: { tree: blockTree(assetIds.map(imageNode)) },
    }),
  );

const loads = (fileId: string, memberId: string) =>
  hasAccessToFile({ fileId, memberId }).pipe(
    Effect.exit,
    Effect.map((exit) => Exit.isSuccess(exit)),
  );

describe("integration block image access", () => {
  it.effect("follows the block's circle, not the image owner", () =>
    Effect.gen(function* () {
      const postId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
      const blockId = yield* seedIntegrationBlock({ postId, teamId: BRUNO_TEAM_ID });
      const image = yield* blockImage(blockId, FABIA_MEMBER_ID);

      yield* showImages(blockId, [image.id]);

      expect(yield* loads(image.id, BRUNO_MEMBER_ID)).toBe(true);
      expect(yield* loads(image.id, FABIA_MEMBER_ID)).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("lets only direct message participants load a message block's images", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const message = yield* db.memberChatMessage.create({
        data: {
          content: { type: "doc", content: [] },
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
        },
        select: { id: true },
      });
      const blockId = yield* seedIntegrationBlock({ messageId: message.id });
      const image = yield* blockImage(blockId);

      yield* showImages(blockId, [image.id]);

      expect(yield* loads(image.id, FABIA_MEMBER_ID)).toBe(true);
      expect(yield* loads(image.id, AUSTIN_MEMBER_ID)).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("lets the creator preview a pending block's images until it is placed", () =>
    Effect.gen(function* () {
      const blockId = yield* seedIntegrationBlock({ teamId: BRUNO_TEAM_ID });
      const image = yield* blockImage(blockId);
      const orphan = yield* blockImage("gone-block");

      yield* showImages(blockId, [image.id]);

      expect(yield* loads(image.id, BRUNO_MEMBER_ID)).toBe(true);
      expect(yield* loads(image.id, FABIA_MEMBER_ID)).toBe(false);
      expect(yield* loads(orphan.id, BRUNO_MEMBER_ID)).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("serves an audience slot's images only to members who pass the slot", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
      const blockId = yield* seedIntegrationBlock({ postId, teamId: ALL_HANDS_TEAM_ID });
      const shown = yield* blockImage(blockId);
      const restricted = yield* blockImage(blockId);
      const stray = yield* blockImage(blockId);

      yield* db.integrationBlock.update({
        where: { id: blockId },
        data: {
          tree: blockTree([
            imageNode(shown.id),
            { type: "uiAudienceSlot", attrs: { slot: "slot_0" } },
          ]),
        },
      });
      yield* db.integrationBlockAudienceSlot.create({
        data: {
          blockId,
          slot: "slot_0",
          kind: "Creator",
          creatorMemberId: BRUNO_MEMBER_ID,
          tree: blockTree([imageNode(restricted.id)]),
          treeText: "",
          revision: 0,
        },
      });

      expect(yield* loads(shown.id, FABIA_MEMBER_ID)).toBe(true);
      expect(yield* loads(restricted.id, BRUNO_MEMBER_ID)).toBe(true);
      expect(yield* loads(restricted.id, FABIA_MEMBER_ID)).toBe(false);
      expect(yield* loads(stray.id, BRUNO_MEMBER_ID)).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );
});
