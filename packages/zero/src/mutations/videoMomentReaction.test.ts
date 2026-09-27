import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { videoMomentReactionClientMutators } from "#mutations/index";

const brunoCtx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

interface SeedVideoAssetOptions {
  readonly orgId: string;
  readonly durationMs: number | null;
}

const seedVideoAsset = Effect.fn(function* ({ orgId, durationMs }: SeedVideoAssetOptions) {
  const db = yield* PrismaService;
  const fileUploadId = createId();

  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: "demo.mp4",
      mimeType: "video/mp4",
      fileSize: 1024,
      memberId: BRUNO_MEMBER_ID,
      bucket: "mux",
      objectUrl: "mux/demo.mp4",
      status: "Uploaded",
    },
  });

  yield* db.videoAsset.create({
    data: { fileUploadId, orgId, durationMs, status: "Ready" },
  });

  return fileUploadId;
});

describe("[zero.client] videoMomentReaction.create", () => {
  it.effect(
    "should insert a reaction bucketed to the second",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const fileUploadId = yield* seedVideoAsset({
          orgId: REINTERSECT_ORG_ID,
          durationMs: 60_000,
        });
        const id = createId();

        const result = yield* runMutator(videoMomentReactionClientMutators.create, {
          args: { id, fileUploadId, emoji: "🔥", timeMs: 12_750, createdAt: Date.now() },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const reaction = yield* db.videoMomentReaction
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(reaction.timeMs).toBe(12_000);
        expect(reaction.memberId).toBe(BRUNO_MEMBER_ID);
        expect(reaction.orgId).toBe(REINTERSECT_ORG_ID);
        expect(reaction.emoji).toBe("🔥");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should clamp the moment to the last whole second of the video",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const fileUploadId = yield* seedVideoAsset({
          orgId: REINTERSECT_ORG_ID,
          durationMs: 5500,
        });
        const id = createId();

        const result = yield* runMutator(videoMomentReactionClientMutators.create, {
          args: { id, fileUploadId, emoji: "👍", timeMs: 9999, createdAt: Date.now() },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const reaction = yield* db.videoMomentReaction
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(reaction.timeMs).toBe(5000);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail on a duplicate reaction in the same second",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const fileUploadId = yield* seedVideoAsset({
          orgId: REINTERSECT_ORG_ID,
          durationMs: null,
        });

        yield* db.videoMomentReaction.create({
          data: {
            id: createId(),
            fileUploadId,
            orgId: REINTERSECT_ORG_ID,
            memberId: BRUNO_MEMBER_ID,
            emoji: "🎉",
            timeMs: 3000,
          },
        });

        const result = yield* runMutator(videoMomentReactionClientMutators.create, {
          args: {
            id: createId(),
            fileUploadId,
            emoji: "🎉",
            timeMs: 3400,
            createdAt: Date.now(),
          },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "Reaction already exists",
              entityName: "videoMomentReaction",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not react to a video in another workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const organization = yield* db.organization.create({ data: { name: "Other workspace" } });
        const fileUploadId = yield* seedVideoAsset({
          orgId: organization.id,
          durationMs: 60_000,
        });

        const result = yield* runMutator(videoMomentReactionClientMutators.create, {
          args: {
            id: createId(),
            fileUploadId,
            emoji: "👍",
            timeMs: 1000,
            createdAt: Date.now(),
          },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "You are not allowed to react to this video" }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] videoMomentReaction.delete", () => {
  it.effect(
    "should delete own reaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const fileUploadId = yield* seedVideoAsset({
          orgId: REINTERSECT_ORG_ID,
          durationMs: 60_000,
        });
        const id = createId();

        yield* db.videoMomentReaction.create({
          data: {
            id,
            fileUploadId,
            orgId: REINTERSECT_ORG_ID,
            memberId: BRUNO_MEMBER_ID,
            emoji: "❤️",
            timeMs: 4000,
          },
        });

        const result = yield* runMutator(videoMomentReactionClientMutators.delete, {
          args: { id },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const deleted = yield* db.videoMomentReaction
          .findFirst({ where: { id } })
          .pipe(Effect.map(Option.fromNullable));

        expect(deleted.pipe(Option.isNone)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to delete another member's reaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const fileUploadId = yield* seedVideoAsset({
          orgId: REINTERSECT_ORG_ID,
          durationMs: 60_000,
        });
        const id = createId();

        yield* db.videoMomentReaction.create({
          data: {
            id,
            fileUploadId,
            orgId: REINTERSECT_ORG_ID,
            memberId: BRUNO_MEMBER_ID,
            emoji: "❤️",
            timeMs: 4000,
          },
        });

        const result = yield* runMutator(videoMomentReactionClientMutators.delete, {
          args: { id },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "You are not allowed to delete this reaction" }),
          ),
        );

        const remaining = yield* db.videoMomentReaction
          .findFirst({ where: { id } })
          .pipe(Effect.map(Option.fromNullable));

        expect(remaining.pipe(Option.isSome)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
