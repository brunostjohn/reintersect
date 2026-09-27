import type { FileTransformStatus } from "@reintersect/database";
import type { RetoolContext } from "retoolrpc";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { cdnPrefixesForStage, LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Ref } from "effect";
import { RetoolRPCService } from "#retoolRpc/rpcService";
import { GetImageTransformBacklog } from "./getImageTransformBacklog";

const STAGING_CONFIG = ConfigProvider.fromMap(new Map([["APP_STAGE", "staging"]]));

interface Backlog {
  readonly ladderRevision: number;
  readonly uncaptioned: Readonly<Record<"customEmojis", number>>;
  readonly unstamped: Readonly<Record<"customEmojis" | "orgs" | "teams" | "users", number>>;
  readonly uploads: Readonly<Record<string, number>>;
}

type RegisteredRun = (
  payload: object,
  context: RetoolContext,
) => Effect.Effect<Backlog, unknown, PrismaService>;

interface SeedUploadOptions {
  readonly mimeType: string;
  readonly transformRevision: number;
  readonly transformStatus: FileTransformStatus | null;
}

const registeredRun = Effect.gen(function* () {
  const runs = yield* Ref.make<ReadonlyArray<RegisteredRun>>([]);
  const retool = {
    register: ({ run }: { readonly run: RegisteredRun }) =>
      Ref.update(runs, (current) => [...current, run]),
  } as unknown as RetoolRPCService;

  yield* Layer.build(
    GetImageTransformBacklog.layer.pipe(Layer.provide(Layer.succeed(RetoolRPCService, retool))),
  );

  return yield* Array.head(yield* Ref.get(runs));
});

describe("GetImageTransformBacklog", () => {
  it.scoped(
    "counts transformable uploads by transform state, unstamped entity images and uncaptioned emoji",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const run = yield* registeredRun;
        const backlog = run({}, {} as RetoolContext).pipe(
          Effect.withConfigProvider(STAGING_CONFIG),
        );

        const seedUpload = ({ mimeType, transformRevision, transformStatus }: SeedUploadOptions) =>
          db.fileUpload.create({
            data: {
              bucket: "aphrodite",
              fileName: "upload",
              fileSize: 10,
              memberId: BRUNO_MEMBER_ID,
              mimeType,
              objectUrl: `uploads/${createId()}`,
              status: "Uploaded",
              transformRevision,
              transformStatus,
            },
          });
        const seedUser = (image: string) =>
          db.user.create({
            data: {
              email: `${createId()}@example.test`,
              emailVerified: true,
              image,
              name: "Backlog",
            },
          });
        const seedEmoji = (image: string, imageTransformedAt: Date | null = null) =>
          db.customEmoji.create({
            data: {
              image,
              imageTransformedAt,
              name: `backlog_${createId().slice(0, 12)}`,
              organizationId: REINTERSECT_ORG_ID,
            },
          });

        const before = yield* backlog;

        yield* seedUpload({ mimeType: "IMAGE/PNG", transformRevision: 0, transformStatus: null });
        yield* seedUpload({
          mimeType: "image/webp",
          transformRevision: 0,
          transformStatus: "Pending",
        });
        yield* seedUpload({
          mimeType: "image/jpeg",
          transformRevision: LADDER_REVISION,
          transformStatus: "Completed",
        });
        yield* seedUpload({
          mimeType: "image/jpeg",
          transformRevision: LADDER_REVISION - 1,
          transformStatus: "Completed",
        });
        yield* seedUpload({
          mimeType: "image/gif",
          transformRevision: 0,
          transformStatus: "Failed",
        });
        yield* seedUpload({
          mimeType: "image/avif",
          transformRevision: LADDER_REVISION,
          transformStatus: "Skipped",
        });
        yield* seedUpload({
          mimeType: "application/pdf",
          transformRevision: 0,
          transformStatus: null,
        });
        yield* seedUpload({
          mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          transformRevision: 0,
          transformStatus: null,
        });
        yield* seedUser("avatars/stored.png");
        yield* seedUser(`${cdnPrefixesForStage("staging")[0]}avatars/cdn.png`);
        yield* seedUser("https://images.example.test/avatar.png");
        yield* seedEmoji("customEmoji/stored/a.png");
        yield* seedEmoji("https://images.example.test/emoji.png");
        yield* seedEmoji("customEmoji/transformed/a.png", new Date(0));

        const after = yield* backlog;

        expect(after.ladderRevision).toBe(LADDER_REVISION);
        expect(
          Array.map(Object.keys(after.uploads), (bucket) => [
            bucket,
            (after.uploads[bucket] ?? 0) - (before.uploads[bucket] ?? 0),
          ]),
        ).toEqual([
          ["untransformed", 2],
          ["pending", 1],
          ["completedCurrent", 1],
          ["completedStale", 1],
          ["skipped", 1],
          ["failed", 1],
        ]);
        expect(after.unstamped).toEqual({
          ...before.unstamped,
          users: before.unstamped.users + 2,
          customEmojis: before.unstamped.customEmojis + 1,
        });
        expect(after.uncaptioned).toEqual({ customEmojis: before.uncaptioned.customEmojis + 1 });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
