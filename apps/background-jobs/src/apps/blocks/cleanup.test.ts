import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { createAllDbsLayer, seedIntegrationBlock, seedPost } from "@reintersect/zero/test";
import { Effect, Option, TestClock } from "effect";
import { IntegrationBlockImageSweep, IntegrationBlockPendingSweep } from "#apps/blocks/cleanup";

const TestLayer = createAllDbsLayer({ seed: true });

const NOW = new Date("2026-10-04T12:00:00.000Z");
const EIGHT_DAYS_AGO = new Date("2026-09-26T12:00:00.000Z");
const TWO_DAYS_AGO = new Date("2026-10-02T12:00:00.000Z");
const JUST_NOW = new Date("2026-10-04T11:59:00.000Z");

const atNow = TestClock.setTime(NOW.getTime());

interface SeedImageOptions {
  readonly locationId: string;
  readonly createdAt: Date;
  readonly uploadLocation?: "IntegrationBlock" | "IntegrationBlockMirror" | "Post";
}

const seedImage = Effect.fn("test.seedBlockImage")(function* ({
  locationId,
  createdAt,
  uploadLocation = "IntegrationBlock",
}: SeedImageOptions) {
  const db = yield* PrismaService;

  return yield* db.fileUpload.create({
    data: {
      fileName: "image.png",
      mimeType: "image/png",
      fileSize: 24,
      memberId: BRUNO_MEMBER_ID,
      uploadLocation,
      locationId,
      bucket: "aphrodite",
      objectUrl: `org/integration-blocks/${locationId}/${createId()}`,
      status: "Uploaded",
      createdAt,
    },
    select: { id: true },
  });
});

const statusOf = (fileId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.fileUpload.findUniqueOrThrow({ where: { id: fileId }, select: { status: true } }),
  ).pipe(Effect.map(({ status }) => status));

describe("IntegrationBlockPendingSweep", () => {
  it.effect(
    "deletes week-old pending blocks with their data and slots, keeping newer and placed ones",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* atNow;

        const postId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
        const abandoned = yield* seedIntegrationBlock({
          teamId: BRUNO_TEAM_ID,
          createdAt: EIGHT_DAYS_AGO,
        });
        const fresh = yield* seedIntegrationBlock({
          teamId: BRUNO_TEAM_ID,
          createdAt: TWO_DAYS_AGO,
        });
        const placed = yield* seedIntegrationBlock({
          postId,
          teamId: BRUNO_TEAM_ID,
          createdAt: EIGHT_DAYS_AGO,
        });

        yield* db.integrationBlockData.create({
          data: { blockId: abandoned, props: {}, state: {} },
        });
        yield* db.integrationBlockAudienceSlot.create({
          data: {
            blockId: abandoned,
            slot: "slot_0",
            kind: "Members",
            tree: { type: "uiBlock", attrs: { catalog: 1, summary: "" }, content: [] },
            treeText: "",
            revision: 0,
            members: { create: { memberId: BRUNO_MEMBER_ID } },
          },
        });

        yield* IntegrationBlockPendingSweep.run({}, Option.none());

        const remaining = yield* db.integrationBlock.findMany({
          where: { id: { in: [abandoned, fresh, placed] } },
          select: { id: true },
        });

        expect(remaining.map(({ id }) => id).sort()).toEqual([fresh, placed].sort());
        expect(yield* db.integrationBlockData.count({ where: { blockId: abandoned } })).toBe(0);
        expect(
          yield* db.integrationBlockAudienceSlot.count({ where: { blockId: abandoned } }),
        ).toBe(0);
        expect(
          yield* db.integrationBlockAudienceMember.count({
            where: { slot: { blockId: abandoned } },
          }),
        ).toBe(0);
      }).pipe(Effect.provide(TestLayer)),
  );
});

const draftHolding = (blockId: string) => ({
  type: "doc",
  content: [
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [{ type: "integrationBlock", attrs: { blockId, appId: "app" } }],
        },
      ],
    },
  ],
});

const blockExists = (blockId: string) =>
  Effect.flatMap(PrismaService, (db) => db.integrationBlock.count({ where: { id: blockId } })).pipe(
    Effect.map((count) => count === 1),
  );

describe("IntegrationBlockPendingSweep with drafts", () => {
  it.effect("keeps a pending block its creator's draft still holds, then cleans it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* atNow;

      const drafted = yield* seedIntegrationBlock({
        teamId: BRUNO_TEAM_ID,
        createdAt: EIGHT_DAYS_AGO,
      });
      const elsewhere = yield* seedIntegrationBlock({
        teamId: BRUNO_TEAM_ID,
        createdAt: EIGHT_DAYS_AGO,
      });
      const draft = yield* db.postDraft.create({
        data: {
          id: createId(),
          memberId: BRUNO_MEMBER_ID,
          teamId: BRUNO_TEAM_ID,
          title: { type: "doc", content: [] },
          content: draftHolding(drafted),
        },
      });

      yield* db.postDraft.create({
        data: {
          id: createId(),
          memberId: FABIA_MEMBER_ID,
          title: { type: "doc", content: [] },
          content: draftHolding(elsewhere),
        },
      });

      yield* IntegrationBlockPendingSweep.run({}, Option.none());

      expect(yield* blockExists(drafted)).toBe(true);
      expect(yield* blockExists(elsewhere)).toBe(false);

      yield* db.postDraft.update({
        where: { id: draft.id },
        data: { content: { type: "doc", content: [] } },
      });
      yield* IntegrationBlockPendingSweep.run({}, Option.none());

      expect(yield* blockExists(drafted)).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("cleans a drafted pending block once the draft is deleted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* atNow;

      const drafted = yield* seedIntegrationBlock({
        teamId: BRUNO_TEAM_ID,
        createdAt: EIGHT_DAYS_AGO,
      });
      const draft = yield* db.postDraft.create({
        data: {
          id: createId(),
          memberId: BRUNO_MEMBER_ID,
          title: { type: "doc", content: [] },
          content: draftHolding(drafted),
        },
      });

      yield* IntegrationBlockPendingSweep.run({}, Option.none());

      expect(yield* blockExists(drafted)).toBe(true);

      yield* db.postDraft.delete({ where: { id: draft.id } });
      yield* IntegrationBlockPendingSweep.run({}, Option.none());

      expect(yield* blockExists(drafted)).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("IntegrationBlockImageSweep", () => {
  it.effect("marks images whose block is gone for deletion after a grace period", () =>
    Effect.gen(function* () {
      yield* atNow;

      const postId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
      const blockId = yield* seedIntegrationBlock({ postId, teamId: BRUNO_TEAM_ID });

      const live = yield* seedImage({ locationId: blockId, createdAt: TWO_DAYS_AGO });
      const orphan = yield* seedImage({ locationId: "gone-block", createdAt: TWO_DAYS_AGO });
      const inFlight = yield* seedImage({ locationId: "inserting-block", createdAt: JUST_NOW });
      const postImage = yield* seedImage({
        locationId: "not-a-block",
        createdAt: TWO_DAYS_AGO,
        uploadLocation: "Post",
      });

      yield* IntegrationBlockImageSweep.run({}, Option.none());

      expect(yield* statusOf(live.id)).toBe("Uploaded");
      expect(yield* statusOf(orphan.id)).toBe("MarkedForDeletion");
      expect(yield* statusOf(inFlight.id)).toBe("Uploaded");
      expect(yield* statusOf(postImage.id)).toBe("Uploaded");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("marks images of another workspace's snapshot once the snapshot is gone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* atNow;

      const postId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
      const team = yield* db.team.findUniqueOrThrow({
        where: { id: BRUNO_TEAM_ID },
        select: { orgId: true },
      });
      const mirror = yield* db.integrationBlockMirror.create({
        data: {
          id: `mirror_${createId()}`,
          originBlockId: createId(),
          peerId: createId(),
          organizationId: team.orgId,
          teamId: BRUNO_TEAM_ID,
          postId,
          appId: createId(),
          appName: "Acme Deploys",
          originWorkspaceName: "Rocicorp",
          blockType: "deploy",
          title: "Deploy web",
          summary: "Shipped",
          tree: { type: "uiBlock", attrs: { catalog: 1, summary: "Shipped" }, content: [] },
          revision: 1,
        },
        select: { id: true },
      });
      const kept = yield* seedImage({
        locationId: mirror.id,
        createdAt: TWO_DAYS_AGO,
        uploadLocation: "IntegrationBlockMirror",
      });
      const orphan = yield* seedImage({
        locationId: "mirror_gone",
        createdAt: TWO_DAYS_AGO,
        uploadLocation: "IntegrationBlockMirror",
      });

      yield* IntegrationBlockImageSweep.run({}, Option.none());

      expect(yield* statusOf(kept.id)).toBe("Uploaded");
      expect(yield* statusOf(orphan.id)).toBe("MarkedForDeletion");
    }).pipe(Effect.provide(TestLayer)),
  );
});
