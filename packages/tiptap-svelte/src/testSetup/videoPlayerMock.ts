import { createRequire } from "node:module";
import path from "node:path";
import { vi } from "vitest";

type VideoPlayerModule = typeof import("@reintersect/ui/video-player");

vi.mock("@reintersect/ui/video-player", async () => {
  const entry = createRequire(import.meta.url).resolve("@reintersect/ui/video-player");
  const leaf = (file: string) =>
    vi.importActual<VideoPlayerModule>(path.join(path.dirname(entry), file));

  const [activeCue, clusterMarkers, glass, reactionBursts] = await Promise.all([
    leaf("activeCue.ts"),
    leaf("clusterMarkers.ts"),
    leaf("glass.ts"),
    leaf("reactionBursts.ts"),
  ]);

  return {
    advanceBursts: reactionBursts.advanceBursts,
    burstVariation: reactionBursts.burstVariation,
    clusterMarkers: clusterMarkers.clusterMarkers,
    FLOATING_SURFACE_CLASS: glass.FLOATING_SURFACE_CLASS,
    findActiveCue: activeCue.findActiveCue,
    loadMediaElements: vi.fn(async () => undefined),
    probeVideoFile: vi.fn(async () => ({ durationMs: null, aspectRatio: null, posterBlob: null })),
    SEEK_JUMP_MS: reactionBursts.SEEK_JUMP_MS,
    VideoController: class StubVideoController {
      readonly root = null;
      readonly seekTo = vi.fn();
    },
    VideoControls: vi.fn(),
    VideoPauseOverlay: vi.fn(),
    VideoReactionBursts: vi.fn(),
    VideoReactionMarkers: vi.fn(),
    VideoSurface: vi.fn(),
    VideoTranscriptPanel: vi.fn(),
  };
});
