import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { videoAssetQueries, videoMomentReactionQueries } from "#queries/videos";

interface VideoQueryContext {
  memberId: string;
  orgId: string;
  userId: string;
}

interface SeedVideoOptions {
  memberId: string;
  orgId: string;
}

const brunoSession = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const austinSession = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const layer = () => createAllDbsLayer({ seed: true });

const seedVideo = Effect.fn("test.seedVideo")(function* ({ memberId, orgId }: SeedVideoOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.fileUpload.create({
    data: {
      id,
      fileName: `${id}.mp4`,
      mimeType: "video/mp4",
      fileSize: 1024,
      memberId,
      bucket: "mux",
      objectUrl: `mux/${id}`,
      status: "Uploaded",
    },
  });
  yield* db.videoAsset.create({
    data: { fileUploadId: id, orgId, status: "Ready", durationMs: 60_000 },
  });

  return id;
});

const sandboxSession = Effect.fn("test.sandboxSession")(function* () {
  const db = yield* PrismaService;
  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID };
});

const assetFor = (ctx: VideoQueryContext, fileUploadId: string) =>
  runZQL(videoAssetQueries.byFileUploadId.fn({ args: { fileUploadId }, ctx }));

const reactionsFor = (ctx: VideoQueryContext, fileUploadId: string) =>
  runZQL(videoMomentReactionQueries.byFileUploadId.fn({ args: { fileUploadId }, ctx }));

describe("videoAssets.byFileUploadId", () => {
  it.effect(
    "returns the asset with its upload to a member of its organization, whose scalar organization id and pinned member id each resolve one row",
    () =>
      Effect.gen(function* () {
        const fileUploadId = yield* seedVideo({
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
        });

        const asset = yield* assetFor(austinSession, fileUploadId);

        expect(asset?.fileUploadId).toBe(fileUploadId);
        expect(asset?.status).toBe("Ready");
        expect(asset?.fileUpload?.id).toBe(fileUploadId);
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "hides the asset from another organization, including a forged orgId, because the scalar organization id plus the pinned member id resolve to nothing there",
    () =>
      Effect.gen(function* () {
        const reintersectVideo = yield* seedVideo({
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
        });
        const sandbox = yield* sandboxSession();
        const sandboxVideo = yield* seedVideo({
          memberId: sandbox.memberId,
          orgId: SANDBOX_ORG_ID,
        });

        const foreign = yield* assetFor(sandbox, reintersectVideo);
        const forged = yield* assetFor({ ...sandbox, orgId: REINTERSECT_ORG_ID }, reintersectVideo);
        const own = yield* assetFor(sandbox, sandboxVideo);
        const crossed = yield* assetFor(brunoSession, sandboxVideo);

        expect(foreign).toBeUndefined();
        expect(forged).toBeUndefined();
        expect(own?.fileUploadId).toBe(sandboxVideo);
        expect(crossed).toBeUndefined();
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "hides the asset from a deactivated member and resolves nothing for an absent upload",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fileUploadId = yield* seedVideo({
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
        });

        yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

        const deactivated = yield* assetFor(austinSession, fileUploadId);
        const missing = yield* assetFor(brunoSession, "missing-video");

        expect(deactivated).toBeUndefined();
        expect(missing).toBeUndefined();
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );
});

describe("videoMomentReactions.byFileUploadId", () => {
  it.effect(
    "orders the upload's reactions by timeMs then id with each member's user",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fileUploadId = yield* seedVideo({
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
        });
        const otherVideo = yield* seedVideo({
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
        });

        yield* db.videoMomentReaction.createMany({
          data: [
            { id: "reaction-c", emoji: "🔥", timeMs: 5000, memberId: BRUNO_MEMBER_ID },
            { id: "reaction-b", emoji: "👍", timeMs: 1000, memberId: AUSTIN_MEMBER_ID },
            { id: "reaction-a", emoji: "🎉", timeMs: 1000, memberId: BRUNO_MEMBER_ID },
          ].map((reaction) => ({ ...reaction, fileUploadId, orgId: REINTERSECT_ORG_ID })),
        });
        yield* db.videoMomentReaction.create({
          data: {
            id: "reaction-other-video",
            emoji: "👍",
            timeMs: 0,
            memberId: BRUNO_MEMBER_ID,
            fileUploadId: otherVideo,
            orgId: REINTERSECT_ORG_ID,
          },
        });

        const reactions = yield* reactionsFor(brunoSession, fileUploadId);

        expect(reactions.map(({ id }) => id)).toStrictEqual([
          "reaction-a",
          "reaction-b",
          "reaction-c",
        ]);
        expect(reactions.map(({ member }) => member?.user?.id)).toStrictEqual([
          BRUNO_USER_ID,
          AUSTIN_USER_ID,
          BRUNO_USER_ID,
        ]);
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "hides reactions from another organization, a deactivated member and an absent upload",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fileUploadId = yield* seedVideo({
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
        });

        yield* db.videoMomentReaction.create({
          data: {
            id: "reaction-hidden",
            emoji: "👍",
            timeMs: 0,
            memberId: BRUNO_MEMBER_ID,
            fileUploadId,
            orgId: REINTERSECT_ORG_ID,
          },
        });

        const sandbox = yield* sandboxSession();
        const foreign = yield* reactionsFor(sandbox, fileUploadId);
        const forged = yield* reactionsFor({ ...sandbox, orgId: REINTERSECT_ORG_ID }, fileUploadId);

        yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

        const deactivated = yield* reactionsFor(austinSession, fileUploadId);
        const missing = yield* reactionsFor(brunoSession, "missing-video");

        expect(foreign).toStrictEqual([]);
        expect(forged).toStrictEqual([]);
        expect(deactivated).toStrictEqual([]);
        expect(missing).toStrictEqual([]);
      }).pipe(Effect.provide(layer())),
    { timeout: 30_000 },
  );
});
