import type { RetoolContext } from "retoolrpc";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer, Ref } from "effect";
import { RetoolRPCService } from "#retoolRpc/rpcService";
import { CountLegacyVideoFileNodesRpc } from "./countLegacyVideoFileNodes";

interface LegacyCount {
  readonly total: number;
  readonly byLocation: Readonly<Record<"Post" | "PostDraft" | "Comment" | "Message", number>>;
  readonly organizations: number;
  readonly byOrganization: ReadonlyArray<{
    readonly organizationId: string;
    readonly count: number;
  }>;
}

type RegisteredRun = (
  payload: object,
  context: RetoolContext,
) => Effect.Effect<LegacyCount, unknown, PrismaService>;

interface SeedUploadOptions {
  readonly id: string;
  readonly mimeType: string;
  readonly uploadLocation: "Post" | "Comment" | "Message";
  readonly bucket?: "aphrodite" | "apollo" | "mux";
}

const registeredRun = Effect.gen(function* () {
  const runs = yield* Ref.make<ReadonlyArray<RegisteredRun>>([]);
  const retool = {
    register: ({ run }: { readonly run: RegisteredRun }) =>
      Ref.update(runs, (current) => [...current, run]),
  } as unknown as RetoolRPCService;

  yield* Layer.build(
    CountLegacyVideoFileNodesRpc.layer.pipe(Layer.provide(Layer.succeed(RetoolRPCService, retool))),
  );

  return yield* Array.head(yield* Ref.get(runs));
});

const seedUpload = Effect.fn("test.seedUpload")(function* ({
  bucket = "aphrodite",
  ...options
}: SeedUploadOptions) {
  const db = yield* PrismaService;

  yield* db.fileUpload.create({
    data: {
      ...options,
      bucket,
      fileName: `${options.id}.bin`,
      fileSize: 4096,
      locationId: `${options.id}-location`,
      memberId: BRUNO_MEMBER_ID,
      objectUrl: `${REINTERSECT_ORG_ID}/uploads/${options.id}`,
      status: "Uploaded",
    },
  });
});

describe("CountLegacyVideoFileNodes", () => {
  it.scoped(
    "counts unconverted aphrodite and apollo video uploads by location and workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const run = yield* registeredRun;

        yield* seedUpload({
          id: "legacy-post-video",
          mimeType: "video/mp4",
          uploadLocation: "Post",
        });
        yield* seedUpload({
          id: "legacy-reply-video",
          mimeType: "video/quicktime",
          uploadLocation: "Comment",
        });
        yield* seedUpload({
          id: "legacy-dm-video",
          mimeType: "video/mp4",
          uploadLocation: "Message",
          bucket: "apollo",
        });
        yield* seedUpload({
          id: "mux-video",
          mimeType: "video/mp4",
          uploadLocation: "Post",
          bucket: "mux",
        });
        yield* seedUpload({ id: "converted-video", mimeType: "video/mp4", uploadLocation: "Post" });
        yield* seedUpload({ id: "legacy-image", mimeType: "image/png", uploadLocation: "Message" });
        yield* db.videoAsset.create({
          data: { fileUploadId: "converted-video", orgId: REINTERSECT_ORG_ID },
        });

        expect(yield* run({}, {} as RetoolContext)).toEqual({
          total: 3,
          byLocation: { Post: 1, PostDraft: 0, Comment: 1, Message: 1 },
          organizations: 1,
          byOrganization: [{ organizationId: REINTERSECT_ORG_ID, count: 3 }],
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 120_000 },
  );
});
