import type { EnsurePageRenderOptions } from "#services/pageRenderTypes";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { PageRender, PageRenderUnsupportedError } from "#services/pageRender";
import { VideoMedia, VideoMediaError } from "#services/videoMedia";
import {
  type AccessibleAssetLayerOptions,
  ASSET_CALLER,
  accessibleAssetLayer,
} from "#testFixtures/accessibleAsset";
import { viewAssetModelOutput } from "./viewAssetModelOutput";

const image = {
  id: "asset-image",
  fileName: "diagram.png",
  mimeType: "image/png",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
  width: null,
  transformStatus: null,
  transformRevision: 0,
  member: { organizationId: ASSET_CALLER.orgId },
};

interface FixtureOptions extends AccessibleAssetLayerOptions {
  readonly missingFramesMs?: ReadonlyArray<number>;
}

const fixture = ({ missingFramesMs = [], ...assets }: FixtureOptions) => {
  const test = accessibleAssetLayer(assets);
  const frameRequests: Array<{ readonly playbackId: string; readonly timeMs: number }> = [];
  const videoMedia = VideoMedia.make({
    fetchFrame: ({ playbackId, timeMs }) =>
      Effect.suspend(() => {
        frameRequests.push({ playbackId, timeMs });

        return missingFramesMs.includes(timeMs)
          ? Effect.fail(new VideoMediaError({ reason: "NotFound", message: "missing" }))
          : Effect.succeed(Buffer.from(`frame-${timeMs}`));
      }),
    fetchRendition: () => Effect.dieMessage("fetchRendition is not used by ViewAsset"),
  });

  return {
    layer: Layer.merge(test.layer, Layer.succeed(VideoMedia, videoMedia)),
    reads: test.reads,
    frameRequests,
  };
};

const output = {
  assetId: "asset-image",
  fileName: "diagram.png",
  mediaCategory: "image" as const,
  fileSize: 3,
  delivery: "native" as const,
  url: "https://app.example/agents/conversation-1",
};

const pageRenderLayer = (failingPages: ReadonlyArray<number> = []) => {
  const rendered: Array<number> = [];
  const layer = Layer.succeed(
    PageRender,
    PageRender.make({
      ensurePageRender: ({ fileUploadId, page }: EnsurePageRenderOptions) =>
        failingPages.includes(page)
          ? Effect.fail(new PageRenderUnsupportedError({ fileUploadId, message: "no pages" }))
          : Effect.sync(() => {
              rendered.push(page);

              return {
                bytes: new Uint8Array([page]),
                mediaType: "image/jpeg",
                width: 1536,
                height: 2048,
              } as const;
            }),
    } as never),
  );

  return { layer, rendered };
};

describe("viewAssetModelOutput", () => {
  it.effect("attaches the asset bytes as a native file part", () => {
    const test = fixture({ files: [image] });

    return Effect.gen(function* () {
      const result = yield* viewAssetModelOutput({
        codingEnabled: true,
        inputModalities: ["text", "image"],
        input: { assetId: "asset-image" },
        output,
      });

      expect(result).toStrictEqual({
        type: "content",
        value: [
          { type: "text", text: JSON.stringify(output) },
          {
            type: "file",
            mediaType: "image/png",
            filename: "diagram.png",
            data: { type: "data", data: new Uint8Array([1, 2, 3]) },
          },
        ],
      });
      expect(test.reads).toEqual(["org-1/agent-attachments/asset-image"]);
    }).pipe(Effect.provide(Layer.merge(test.layer, pageRenderLayer().layer)));
  });

  it.effect("passes non-native results through as JSON without reading bytes", () => {
    const test = fixture({ files: [image] });
    const textOutput = { ...output, delivery: "text" as const, text: "hello" };

    return Effect.gen(function* () {
      const result = yield* viewAssetModelOutput({
        codingEnabled: true,
        inputModalities: ["text", "image"],
        input: { assetId: "asset-image" },
        output: textOutput,
      });

      expect(result).toStrictEqual({ type: "json", value: textOutput });
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(Layer.merge(test.layer, pageRenderLayer().layer)));
  });

  it.effect.each([
    {
      codingEnabled: true,
      note: "This file is larger than the 20 MB native input limit. Use DownloadAsset to put it in the sandbox and shrink it there.",
    },
    {
      codingEnabled: false,
      note: "This file is larger than the 20 MB native input limit. It cannot be inspected further in this conversation.",
    },
  ])(
    "downgrades to a note when the bytes exceed the native cap (coding $codingEnabled)",
    ({ codingEnabled, note }) => {
      const test = fixture({
        files: [image],
        bytes: new Uint8Array(20 * 1024 * 1024 + 1),
      });

      return Effect.gen(function* () {
        const result = yield* viewAssetModelOutput({
          codingEnabled,
          inputModalities: ["text", "image"],
          input: { assetId: "asset-image" },
          output,
        });

        expect(result).toMatchObject({
          type: "json",
          value: { ...output, delivery: "unsupported", note },
        });
      }).pipe(Effect.provide(Layer.merge(test.layer, pageRenderLayer().layer)));
    },
  );

  it.effect("returns error text when access was lost", () => {
    const test = fixture({ files: [{ ...image, memberId: "member-2" }] });

    return Effect.gen(function* () {
      const result = yield* viewAssetModelOutput({
        codingEnabled: true,
        inputModalities: ["text", "image"],
        input: { assetId: "asset-image" },
        output,
      });

      expect(result.type).toBe("error-text");
      expect(JSON.parse(String(result.value))).toMatchObject({
        error: { _tag: "AssetNotFoundError", assetId: "asset-image" },
      });
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(Layer.merge(test.layer, pageRenderLayer().layer)));
  });
});

const report = {
  id: "asset-report",
  fileName: "report.pdf",
  mimeType: "application/pdf",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
  pageCount: 12,
  parts: Array.from({ length: 12 }, (_, index) => ({
    kind: "Page" as const,
    index,
    label: String(index + 1),
    text: `Page ${index + 1}`,
    figureHeavy: index !== 1,
  })),
};

const rangeOutput = {
  assetId: report.id,
  fileName: report.fileName,
  mediaCategory: "pdf" as const,
  fileSize: 3,
  delivery: "text" as const,
  text: "[page 1]\nPage 1",
  range: { kind: "page" as const, from: 1, to: 3 },
  url: "https://app.example/agents/conversation-1",
};

describe("viewAssetModelOutput page images", () => {
  it.effect("attaches the figure-heavy pages of a ranged read", () => {
    const test = fixture({ files: [report] });
    const pages = pageRenderLayer();

    return Effect.gen(function* () {
      const result = yield* viewAssetModelOutput({
        codingEnabled: true,
        inputModalities: ["text", "image"],
        input: { assetId: report.id, page: 1, pageEnd: 3 },
        output: rangeOutput,
      });

      expect(result.type).toBe("content");
      expect(result.value).toStrictEqual([
        {
          type: "text",
          text: JSON.stringify({
            ...rangeOutput,
            note: "Images of pages 1, 3 follow, since they are mostly figures.",
          }),
        },
        {
          type: "file",
          mediaType: "image/jpeg",
          filename: "report.pdf page 1.jpg",
          data: { type: "data", data: new Uint8Array([0]) },
        },
        {
          type: "file",
          mediaType: "image/jpeg",
          filename: "report.pdf page 3.jpg",
          data: { type: "data", data: new Uint8Array([2]) },
        },
      ]);
      expect(pages.rendered).toStrictEqual([0, 2]);
    }).pipe(Effect.provide(Layer.merge(test.layer, pages.layer)));
  });

  it.effect("caps the attached page images at four per call", () => {
    const test = fixture({ files: [report] });
    const pages = pageRenderLayer();

    return Effect.gen(function* () {
      const result = yield* viewAssetModelOutput({
        codingEnabled: true,
        inputModalities: ["text", "image"],
        input: { assetId: report.id, page: 1, pageEnd: 12 },
        output: { ...rangeOutput, range: { kind: "page", from: 1, to: 12 } },
      });

      expect(result.type).toBe("content");
      expect(pages.rendered).toStrictEqual([0, 2, 3, 4]);
      expect(JSON.stringify(result.value)).toContain("RenderAssetPage shows any one of them");
    }).pipe(Effect.provide(Layer.merge(test.layer, pages.layer)));
  });

  it.effect("drops a page image that fails to render and says so", () => {
    const test = fixture({ files: [report] });
    const pages = pageRenderLayer([0]);

    return Effect.gen(function* () {
      const result = yield* viewAssetModelOutput({
        codingEnabled: true,
        inputModalities: ["text", "image"],
        input: { assetId: report.id, page: 1, pageEnd: 3 },
        output: rangeOutput,
      });

      expect(result.type).toBe("content");
      expect(Array.isArray(result.value) && result.value.length).toBe(2);
      expect(JSON.stringify(result.value)).toContain(
        "No image could be rendered for page 1; RenderAssetPage can try again.",
      );
    }).pipe(Effect.provide(Layer.merge(test.layer, pages.layer)));
  });

  it.effect("keeps ranged text as JSON when the model cannot see images", () => {
    const test = fixture({ files: [report] });
    const pages = pageRenderLayer();

    return Effect.gen(function* () {
      const result = yield* viewAssetModelOutput({
        codingEnabled: true,
        inputModalities: ["text"],
        input: { assetId: report.id, page: 1, pageEnd: 3 },
        output: rangeOutput,
      });

      expect(result).toStrictEqual({ type: "json", value: rangeOutput });
      expect(pages.rendered).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.merge(test.layer, pages.layer)));
  });

  it.effect("never delivers an outline natively", () => {
    const test = fixture({ files: [report] });
    const pages = pageRenderLayer();
    const outline = {
      ...rangeOutput,
      delivery: "outline" as const,
      text: undefined,
      range: undefined,
      outline: [],
      peek: "Page 1",
    };

    return Effect.gen(function* () {
      const result = yield* viewAssetModelOutput({
        codingEnabled: true,
        inputModalities: ["text", "image", "pdf"],
        input: { assetId: report.id },
        output: outline,
      });

      expect(result).toStrictEqual({ type: "json", value: outline });
      expect(test.reads).toEqual([]);
      expect(pages.rendered).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.merge(test.layer, pages.layer)));
  });

  describe("videos", () => {
    const video = {
      id: "asset-video",
      fileName: "demo.mp4",
      mimeType: "video/mp4",
      fileSize: 3,
      memberId: ASSET_CALLER.memberId,
      videoAsset: {
        status: "Ready" as const,
        playbackId: "playback-1",
        durationMs: 60_000,
        transcriptStatus: "Ready" as const,
        staticRenditionStatus: "Ready" as const,
      },
    };
    const videoOutput = {
      assetId: "asset-video",
      fileName: "demo.mp4",
      mediaCategory: "video" as const,
      fileSize: 3,
      delivery: "text" as const,
      text: "transcript",
      url: "https://app.example/agents/conversation-1",
      video: {
        status: "ready" as const,
        durationMs: 60_000,
        transcript: "ready" as const,
        fromMs: 0,
        toMs: 60_000,
        keyframeTimesMs: [12_000, 45_000, 83_000],
      },
    };
    const frame = (timeMs: number, filename: string) => ({
      type: "file",
      mediaType: "image/jpeg",
      filename,
      data: { type: "data", data: Buffer.from(`frame-${timeMs}`) },
    });

    it.effect("attaches every keyframe as a JPEG in time order", () => {
      const test = fixture({ files: [video] });

      return Effect.gen(function* () {
        const result = yield* viewAssetModelOutput({
          codingEnabled: true,
          inputModalities: ["text", "image"],
          input: { assetId: "asset-video" },
          output: videoOutput,
        });

        expect(result).toStrictEqual({
          type: "content",
          value: [
            {
              type: "text",
              text: JSON.stringify({
                ...videoOutput,
                note: "Frames attached at 0:12, 0:45, 1:23.",
              }),
            },
            frame(12_000, "frame-0m12s.jpg"),
            frame(45_000, "frame-0m45s.jpg"),
            frame(83_000, "frame-1m23s.jpg"),
          ],
        });
        expect(test.frameRequests).toEqual([
          { playbackId: "playback-1", timeMs: 12_000 },
          { playbackId: "playback-1", timeMs: 45_000 },
          { playbackId: "playback-1", timeMs: 83_000 },
        ]);
      }).pipe(Effect.provide(Layer.merge(test.layer, pageRenderLayer().layer)));
    });

    it.effect("names the frames that could not be loaded", () => {
      const test = fixture({ files: [video], missingFramesMs: [45_000] });

      return Effect.gen(function* () {
        const result = yield* viewAssetModelOutput({
          codingEnabled: true,
          inputModalities: ["text", "image"],
          input: { assetId: "asset-video" },
          output: videoOutput,
        });

        expect(result).toStrictEqual({
          type: "content",
          value: [
            {
              type: "text",
              text: JSON.stringify({
                ...videoOutput,
                video: { ...videoOutput.video, keyframeTimesMs: [12_000, 83_000] },
                note: "Frames attached at 0:12, 1:23. Frames at 0:45 could not be loaded.",
              }),
            },
            frame(12_000, "frame-0m12s.jpg"),
            frame(83_000, "frame-1m23s.jpg"),
          ],
        });
      }).pipe(Effect.provide(Layer.merge(test.layer, pageRenderLayer().layer)));
    });

    it.effect("falls back to the transcript when no frame arrives", () => {
      const test = fixture({ files: [video], missingFramesMs: [12_000, 45_000, 83_000] });

      return Effect.gen(function* () {
        const result = yield* viewAssetModelOutput({
          codingEnabled: true,
          inputModalities: ["text", "image"],
          input: { assetId: "asset-video" },
          output: videoOutput,
        });

        expect(result).toStrictEqual({
          type: "json",
          value: {
            ...videoOutput,
            video: { ...videoOutput.video, keyframeTimesMs: [] },
            note: "Frames could not be loaded; transcript only.",
          },
        });
      }).pipe(Effect.provide(Layer.merge(test.layer, pageRenderLayer().layer)));
    });

    it.effect("keeps the transcript when the frames stage loses access to the asset", () => {
      const test = fixture({ files: [{ ...video, memberId: "member-2" }] });

      return Effect.gen(function* () {
        const result = yield* viewAssetModelOutput({
          codingEnabled: true,
          inputModalities: ["text", "image"],
          input: { assetId: "asset-video" },
          output: videoOutput,
        });

        expect(result).toStrictEqual({
          type: "json",
          value: {
            ...videoOutput,
            video: { ...videoOutput.video, keyframeTimesMs: [] },
            note: "Frames could not be loaded; transcript only.",
          },
        });
        expect(test.frameRequests).toEqual([]);
      }).pipe(Effect.provide(Layer.merge(test.layer, pageRenderLayer().layer)));
    });

    it.effect("passes a video without planned keyframes through as JSON", () => {
      const test = fixture({ files: [video] });
      const transcriptOnly = {
        ...videoOutput,
        video: { ...videoOutput.video, keyframeTimesMs: [] },
      };

      return Effect.gen(function* () {
        const result = yield* viewAssetModelOutput({
          codingEnabled: true,
          inputModalities: ["text", "image"],
          input: { assetId: "asset-video" },
          output: transcriptOnly,
        });

        expect(result).toStrictEqual({ type: "json", value: transcriptOnly });
        expect(test.frameRequests).toEqual([]);
      }).pipe(Effect.provide(Layer.merge(test.layer, pageRenderLayer().layer)));
    });
  });
});
