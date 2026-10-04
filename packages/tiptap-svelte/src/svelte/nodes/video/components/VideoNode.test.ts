// @vitest-environment jsdom

import type { VideoPhase, VideoTokens } from "@reintersect/ui/video-player";
import type { ReactiveQueryStatus } from "#svelte/adapters/reactiveQuery.ts";
import type { VideoAdapter } from "#svelte/nodes/video/adapter.ts";
import type { VideoAssetData, VideoPlayback } from "#svelte/nodes/video/types.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import { refreshableQuery } from "#svelte/nodes/video/adapter.ts";
import VideoNode from "./VideoNode.svelte";

interface SurfaceProps {
  phase: VideoPhase;
  playbackId: string | null;
  tokens: VideoTokens | null;
  posterUrl: string | null;
  blurhash: string | null;
  aspectRatio: string;
}

const { surface } = vi.hoisted(() => ({
  surface: { props: undefined as SurfaceProps | undefined },
}));

vi.mock("@mux/upchunk", () => ({ createUpload: vi.fn() }));

const uiStubs = vi.hoisted(() => {
  const create = () => {
    class IsPhoneStub {
      readonly current = false;
    }

    return {
      Button: vi.fn(),
      Collapsible: {},
      cn: (...classes: ReadonlyArray<unknown>) => classes.filter(Boolean).join(" "),
      IsPhone: IsPhoneStub,
      Shimmer: vi.fn(),
    };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { IsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), IsPhone };
});
vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/components/Button", async () => ({ default: (await uiStubs()).Button }));
vi.mock("@reintersect/ui/components/Shimmer", async () => ({ default: (await uiStubs()).Shimmer }));
vi.mock("@reintersect/ui/components/Collapsible", async () => (await uiStubs()).Collapsible);

vi.mock("@reintersect/ui/video-player", () => {
  class VideoControllerStub {
    readonly media = null;
    readonly currentTimeMs = 0;
    readonly durationMs = 0;
    readonly paused = true;
    readonly ended = false;
    readonly seeking = false;

    seekTo = () => undefined;

    onFirstPlay = () => () => undefined;
  }

  return {
    findActiveCue: vi.fn(),
    loadMediaElements: () => Promise.resolve(),
    VideoController: VideoControllerStub,
    VideoPauseOverlay: vi.fn(),
    VideoReactionBursts: vi.fn(),
    VideoReactionMarkers: vi.fn(),
    VideoSurface: (_anchor: Node, props: SurfaceProps) => {
      surface.props = props;
    },
    VideoTranscriptPanel: vi.fn(),
  };
});

const VIDEO_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/video-adapter");
const RICH_CONTENT_INTERACTIVE_KEY = Symbol.for("@reintersect/tiptap/rich-content-interactive");

const POSTER = "https://assets.example.test/poster.webp";

const TOKENS: VideoTokens = {
  playback: "playback-jwt",
  thumbnail: "thumb-jwt",
  storyboard: "sb-jwt",
};

const READY_ASSET: VideoAssetData = {
  status: "ready",
  playbackId: "playback-1",
  aspectRatio: "16:9",
  durationMs: 65_000,
  transcriptStatus: "None",
  posterUrl: POSTER,
  blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
};

const READY_PLAYBACK: VideoPlayback = {
  status: "ready",
  playbackId: "playback-1",
  tokens: TOKENS,
  expiresAt: null,
  durationMs: 65_000,
  aspectRatio: "16:9",
};

const assetQuery = (status: ReactiveQueryStatus, current?: VideoAssetData) => ({
  current,
  status,
  stale: false,
  error: undefined,
  details: { source: "static" as const },
});

const staticAdapter = (asset: ReturnType<typeof assetQuery>): VideoAdapter => ({
  useAsset: () => asset,
  usePlayback: (args) =>
    refreshableQuery(settledQuery(args().enabled ? READY_PLAYBACK : undefined), () => undefined),
  posterSources: (fileUploadId) => [`https://assets.example.test/${fileUploadId}/thumb.webp`],
  openMoment: () => Promise.resolve("unavailable"),
  onOutcome: () => undefined,
});

const NODE = {
  id: "upload-1",
  title: "Walkthrough.mp4",
  size: 1024,
  type: "video/mp4",
  durationMs: null,
  aspectRatio: null,
};

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (adapter: VideoAdapter | undefined, interactive = true) => {
  mounted.push(
    mount(VideoNode, {
      target: document.body,
      props: NODE,
      context: new Map<unknown, unknown>([
        [RICH_CONTENT_INTERACTIVE_KEY, { current: interactive }],
        ...(adapter ? [[VIDEO_ADAPTER_KEY, adapter] as const] : []),
      ]),
    }),
  );
  flushSync();
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  surface.props = undefined;
});

describe("VideoNode with a static video adapter", () => {
  it("plays from the adapter's asset and playback data without Zero or an upload provider", () => {
    render(staticAdapter(assetQuery("complete", READY_ASSET)));

    expect(surface.props).toMatchObject({
      phase: "ready",
      playbackId: "playback-1",
      tokens: TOKENS,
      posterUrl: POSTER,
      blurhash: READY_ASSET.blurhash,
    });
  });

  it.each([
    { status: "loading", current: undefined, phase: "pending" },
    { status: "incomplete", current: { ...READY_ASSET, status: "preparing" }, phase: "preparing" },
    { status: "notFound", current: undefined, phase: "unavailable" },
    { status: "error", current: undefined, phase: "unavailable" },
  ] satisfies ReadonlyArray<{
    status: ReactiveQueryStatus;
    current: VideoAssetData | undefined;
    phase: VideoPhase;
  }>)("shows the $phase phase for a $status asset", ({ status, current, phase }) => {
    render(staticAdapter(assetQuery(status, current)));

    expect(surface.props?.phase).toBe(phase);
    expect(surface.props?.tokens).toBeNull();
  });

  it("renders the static poster from the adapter while the row is not interactive", () => {
    render(staticAdapter(assetQuery("complete", READY_ASSET)), false);

    expect(surface.props).toBeUndefined();
    expect(document.querySelector("img")?.getAttribute("src")).toBe(
      "https://assets.example.test/upload-1/thumb.webp",
    );
  });
});

describe("VideoNode without a video adapter", () => {
  it("falls back to the static block instead of throwing", () => {
    render(undefined);

    expect(surface.props).toBeUndefined();
    expect(document.querySelector("[data-type='video']")?.getAttribute("data-id")).toBe("upload-1");
    expect(document.querySelector("img")).toBeNull();
  });
});
