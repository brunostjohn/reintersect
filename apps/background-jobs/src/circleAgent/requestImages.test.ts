import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { GetFileCause, S3Error } from "@reintersect/effect/errors";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, Layer, Option, Order } from "effect";
import { vi } from "vitest";
import { Audience } from "#ai/tools/audience";
import { VideoMedia, VideoMediaError } from "#services/videoMedia";
import {
  imageAssetIds,
  loadRequestImages,
  REQUEST_VIDEO_KEYFRAMES,
  TURN_IMAGE_BUDGET,
  videoAssetIds,
} from "./requestImages";

const image = (id: string) => ({ type: "image", attrs: { id, title: `${id}.png` } });

const videoNode = (id: string) => ({
  type: "video",
  attrs: { id, title: `${id}.mp4`, size: 10, type: "video/mp4", durationMs: 90_000 },
});

const requestOf = (...ids: ReadonlyArray<string>) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "What is wrong here?" }] },
    ...Array.map(ids, image),
  ],
});

interface RequestWithVideosOptions {
  readonly images: ReadonlyArray<string>;
  readonly videos: ReadonlyArray<string>;
}

const requestWithVideos = ({ images, videos }: RequestWithVideosOptions) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "What happens in these?" }] },
    ...Array.map(videos, videoNode),
    ...Array.map(images, image),
  ],
});

const upload = (id: string, mimeType = "image/png") => ({
  id,
  fileName: `${id}.png`,
  memberId: "member-1",
  mimeType,
  fileSize: 3,
  width: 800,
  transformStatus: "Completed",
  transformRevision: LADDER_REVISION,
  bucket: "aphrodite",
  objectUrl: id,
  uploadLocation: "Message",
  locationId: "message-1",
  agentConversationId: null,
  agentConversationAttachment: null,
  member: { organizationId: "org-1" },
  videoAsset: null,
});

const READY_VIDEO = {
  status: "Ready" as const,
  playbackId: "playback",
  durationMs: 90_000,
  transcriptStatus: "Ready" as const,
  staticRenditionStatus: "Ready" as const,
};

interface VideoState {
  readonly status: "Ready" | "Preparing";
}

const videoUpload = (id: string, state: VideoState | null = READY_VIDEO) => ({
  ...upload(id, "video/mp4"),
  fileName: `${id}.mp4`,
  videoAsset: state === null ? null : { ...READY_VIDEO, ...state, playbackId: `playback-${id}` },
});

const AUDIENCE = Audience.Pair({
  memberIds: ["member-1", "member-2"],
  allowedCircleIds: [],
  sourceMessageId: "message-1",
});

const MEMBER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

interface FixtureOptions {
  readonly uploads: ReadonlyArray<ReturnType<typeof upload> | ReturnType<typeof videoUpload>>;
  readonly unreadable?: ReadonlyArray<string>;
  readonly missingFrames?: ReadonlyArray<string>;
}

const fixture = ({ uploads, unreadable = [], missingFrames = [] }: FixtureOptions) => {
  const findUnique = vi.fn(({ where }: { readonly where: { readonly id: string } }) =>
    Effect.succeed(Option.getOrNull(Array.findFirst(uploads, ({ id }) => id === where.id))),
  );
  const readFile = vi.fn(({ key }: { readonly key: string }) =>
    Array.some(unreadable, (id) => key.includes(id))
      ? Effect.fail(new S3Error({ cause: new GetFileCause({ message: "unreadable" }) }))
      : Effect.succeed(new Uint8Array([1, 2, 3])),
  );
  const fetchFrame = vi.fn(
    ({ playbackId, timeMs }: { readonly playbackId: string; readonly timeMs: number }) =>
      Array.contains(missingFrames, `${playbackId}@${timeMs}`)
        ? Effect.fail(new VideoMediaError({ reason: "NotFound", message: "missing" }))
        : Effect.succeed(new Uint8Array([9, timeMs / 1000])),
  );
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      fileUpload: { findUnique },
      memberChatMessage: { findFirst: () => Effect.succeed({ id: "message-1" }) },
    } as never),
    Layer.succeed(S3Service, { readFile } as never),
    Layer.succeed(VideoMedia, { fetchFrame } as never),
  );

  return { findUnique, readFile, fetchFrame, layer };
};

const framedIds = (fetchFrame: ReturnType<typeof fixture>["fetchFrame"]) =>
  Array.map(fetchFrame.mock.calls, ([{ playbackId, timeMs }]) => `${playbackId}@${timeMs}`);

const requestedIds = (findUnique: ReturnType<typeof fixture>["findUnique"]) =>
  Array.map(findUnique.mock.calls, ([{ where }]) => where.id);

describe("imageAssetIds", () => {
  it("lists distinct images in document order and skips files", () => {
    expect(
      imageAssetIds({
        type: "doc",
        content: [
          image("asset-1"),
          image("asset-2"),
          image("asset-1"),
          { type: "file", attrs: { id: "asset-file" } },
          image("asset-3"),
        ],
      }),
    ).toEqual(["asset-1", "asset-2", "asset-3"]);
  });
});

describe("loadRequestImages", () => {
  it("budgets six images a turn", () => {
    expect(TURN_IMAGE_BUDGET).toBe(6);
  });

  it.effect(
    "fills the budget from the request, then the thread, then the window, newest first",
    () => {
      const ids = ["r1", "r2", "t1", "t2", "t3", "w1", "w2"];
      const { findUnique, layer } = fixture({ uploads: Array.map(ids, (id) => upload(id)) });

      return Effect.gen(function* () {
        const images = yield* loadRequestImages({
          content: requestOf("r1", "r2"),
          threadImageIds: ["t1", "t2", "t3"],
          windowImageIds: ["w1", "w2"],
          audience: AUDIENCE,
          member: MEMBER,
          acceptsImages: true,
        });

        expect(Array.map(images, ({ assetId }) => assetId)).toEqual([
          "r1",
          "r2",
          "t3",
          "t2",
          "t1",
          "w2",
        ]);
        expect(images[0]).toEqual({
          assetId: "r1",
          image: new Uint8Array([1, 2, 3]),
          mediaType: "image/jpeg",
        });
        expect(requestedIds(findUnique)).not.toContain("w1");
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("loads an image the thread repeats from the request only once", () => {
    const { readFile, layer } = fixture({ uploads: [upload("r1"), upload("t1")] });

    return Effect.gen(function* () {
      const images = yield* loadRequestImages({
        content: requestOf("r1"),
        threadImageIds: ["r1", "t1"],
        windowImageIds: ["t1", "r1"],
        audience: AUDIENCE,
        member: MEMBER,
        acceptsImages: true,
      });

      expect(Array.map(images, ({ assetId }) => assetId)).toEqual(["r1", "t1"]);
      expect(readFile).toHaveBeenCalledTimes(2);
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips images it cannot see or send and fills the budget from later messages", () => {
    const thread = ["t1", "t2", "t3", "t4", "t5", "t6"];
    const { layer } = fixture({
      uploads: [upload("vector", "image/svg+xml"), ...Array.map(thread, (id) => upload(id))],
    });

    return Effect.gen(function* () {
      const images = yield* loadRequestImages({
        content: requestOf("vector", "hidden"),
        threadImageIds: thread,
        audience: AUDIENCE,
        member: MEMBER,
        acceptsImages: true,
      });

      expect(Array.map(images, ({ assetId }) => assetId)).toEqual([
        "t6",
        "t5",
        "t4",
        "t3",
        "t2",
        "t1",
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("leaves out an image whose bytes cannot be read", () => {
    const { layer } = fixture({ uploads: [upload("r1"), upload("r2")], unreadable: ["r1"] });

    return Effect.gen(function* () {
      const images = yield* loadRequestImages({
        content: requestOf("r1", "r2"),
        audience: AUDIENCE,
        member: MEMBER,
        acceptsImages: true,
      });

      expect(Array.map(images, ({ assetId }) => assetId)).toEqual(["r2"]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("loads nothing when the model takes no images", () => {
    const { findUnique, readFile, layer } = fixture({ uploads: [upload("r1"), upload("t1")] });

    return Effect.gen(function* () {
      const images = yield* loadRequestImages({
        content: requestOf("r1"),
        threadImageIds: ["t1"],
        audience: AUDIENCE,
        member: MEMBER,
        acceptsImages: false,
      });

      expect(images).toEqual([]);
      expect(findUnique).not.toHaveBeenCalled();
      expect(readFile).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips an image the audience cannot see", () => {
    const { layer } = fixture({ uploads: [] });

    return Effect.gen(function* () {
      const images = yield* loadRequestImages({
        content: requestOf("r1"),
        audience: Audience.Circle({
          circleId: "circle-1",
          allowedCircleIds: ["circle-1"],
          sourcePostId: "post-1",
          sourceReplyId: Option.none(),
        }),
        member: MEMBER,
        acceptsImages: true,
      });

      expect(images).toEqual([]);
    }).pipe(Effect.provide(layer));
  });
});

describe("videoAssetIds", () => {
  it("lists distinct videos in document order and skips images", () => {
    expect(
      videoAssetIds({
        type: "doc",
        content: [videoNode("v1"), image("asset-1"), videoNode("v2"), videoNode("v1")],
      }),
    ).toEqual(["v1", "v2"]);
  });
});

describe("loadRequestImages with request videos", () => {
  it("takes two keyframes per video", () => {
    expect(REQUEST_VIDEO_KEYFRAMES).toBe(2);
  });

  it.effect(
    "adds evenly spaced keyframes after the request images, then fills from the thread",
    () => {
      const { fetchFrame, layer } = fixture({
        uploads: [upload("r1"), videoUpload("v1"), videoUpload("v2"), upload("t1"), upload("t2")],
      });

      return Effect.gen(function* () {
        const images = yield* loadRequestImages({
          content: requestWithVideos({ images: ["r1"], videos: ["v1", "v2"] }),
          threadImageIds: ["t1", "t2"],
          audience: AUDIENCE,
          member: MEMBER,
          acceptsImages: true,
        });

        expect(Array.map(images, ({ assetId }) => assetId)).toEqual([
          "r1",
          "v1",
          "v1",
          "v2",
          "v2",
          "t2",
        ]);
        expect(images[1]).toEqual({
          assetId: "v1",
          image: new Uint8Array([9, 22]),
          mediaType: "image/jpeg",
        });
        expect(Array.sort(framedIds(fetchFrame), Order.string)).toEqual([
          "playback-v1@22500",
          "playback-v1@67500",
          "playback-v2@22500",
          "playback-v2@67500",
        ]);
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("keeps request images ahead of keyframes when the budget runs out", () => {
    const ids = ["r1", "r2", "r3", "r4", "r5"];
    const { layer } = fixture({
      uploads: [...Array.map(ids, (id) => upload(id)), videoUpload("v1"), upload("t1")],
    });

    return Effect.gen(function* () {
      const images = yield* loadRequestImages({
        content: requestWithVideos({ images: ids, videos: ["v1"] }),
        threadImageIds: ["t1"],
        audience: AUDIENCE,
        member: MEMBER,
        acceptsImages: true,
      });

      expect(Array.map(images, ({ assetId }) => assetId)).toEqual([...ids, "v1"]);
      expect(images).toHaveLength(TURN_IMAGE_BUDGET);
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips videos that are still processing or that the audience cannot see", () => {
    const { fetchFrame, layer } = fixture({
      uploads: [
        videoUpload("v-processing", { status: "Preparing" }),
        videoUpload("v-unprocessed", null),
        videoUpload("v3"),
      ],
    });

    return Effect.gen(function* () {
      const images = yield* loadRequestImages({
        content: requestWithVideos({
          images: [],
          videos: ["v-processing", "v-unprocessed", "v-hidden", "v3"],
        }),
        audience: AUDIENCE,
        member: MEMBER,
        acceptsImages: true,
      });

      expect(Array.map(images, ({ assetId }) => assetId)).toEqual(["v3", "v3"]);
      expect(Array.sort(framedIds(fetchFrame), Order.string)).toEqual([
        "playback-v3@22500",
        "playback-v3@67500",
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("leaves out a frame Mux cannot serve", () => {
    const { layer } = fixture({
      uploads: [videoUpload("v1")],
      missingFrames: ["playback-v1@22500"],
    });

    return Effect.gen(function* () {
      const images = yield* loadRequestImages({
        content: requestWithVideos({ images: [], videos: ["v1"] }),
        audience: AUDIENCE,
        member: MEMBER,
        acceptsImages: true,
      });

      expect(images).toEqual([
        { assetId: "v1", image: new Uint8Array([9, 67]), mediaType: "image/jpeg" },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("fetches no frames when the model takes no images", () => {
    const { fetchFrame, findUnique, layer } = fixture({ uploads: [videoUpload("v1")] });

    return Effect.gen(function* () {
      const images = yield* loadRequestImages({
        content: requestWithVideos({ images: [], videos: ["v1"] }),
        audience: AUDIENCE,
        member: MEMBER,
        acceptsImages: false,
      });

      expect(images).toEqual([]);
      expect(findUnique).not.toHaveBeenCalled();
      expect(fetchFrame).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});
