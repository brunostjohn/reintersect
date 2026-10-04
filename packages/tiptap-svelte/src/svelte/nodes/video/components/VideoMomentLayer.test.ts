// @vitest-environment jsdom

import type { VideoMarker, VideoReactionToggle } from "@reintersect/ui/video-player";
import type { Snippet } from "svelte";
import type { VideoAdapter } from "#svelte/nodes/video/adapter.ts";
import type { VideoMomentActions } from "#svelte/nodes/video/momentActions.ts";
import type { VideoPlayerController } from "#svelte/nodes/video/playerController.svelte.ts";
import type { VideoMomentSlots } from "./VideoMomentLayer.svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import { NO_VIDEO_DATA } from "#svelte/nodes/video/adapter.ts";
import VideoMomentLayer from "./VideoMomentLayer.svelte";
import VideoMomentLayerHarness from "./VideoMomentLayerHarness.test.svelte";

interface MarkersStubProps {
  markers?: ReadonlyArray<VideoMarker>;
  onToggle?: (toggle: VideoReactionToggle) => void;
}

const { markersPanel, bursts } = vi.hoisted(() => ({
  markersPanel: {
    onToggle: undefined as MarkersStubProps["onToggle"],
    markers: undefined as MarkersStubProps["markers"],
  },
  bursts: { fire: vi.fn() },
}));

vi.mock("@reintersect/ui/video-player", async () => ({
  VideoPauseOverlay: (await import("./VideoPauseOverlayStub.test.svelte")).default,
  VideoReactionBursts: () => ({ fire: bursts.fire }),
  VideoReactionMarkers: (_anchor: Node, props: MarkersStubProps) => {
    markersPanel.onToggle = props.onToggle;
    markersPanel.markers = props.markers;
  },
}));

const VIDEO_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/video-adapter");

const videoAdapter = (markers: ReadonlyArray<VideoMarker>): VideoAdapter => ({
  useAsset: () => NO_VIDEO_DATA,
  usePlayback: () => NO_VIDEO_DATA,
  useMomentReactions: () => settledQuery(markers),
  posterSources: () => [],
  openMoment: () => Promise.resolve("unavailable"),
  onOutcome: () => undefined,
});

const reactions = { current: [] as ReadonlyArray<VideoMarker> };

const adapterContext = () => new Map([[VIDEO_ADAPTER_KEY, videoAdapter(reactions.current)]]);

const PAUSED_AT_42_7_SECONDS = {
  currentTimeMs: 42_700,
  durationMs: 60_000,
  paused: true,
  ended: false,
  seeking: false,
} as unknown as VideoPlayerController;

const ownReaction = (timeMs: number): VideoMarker => ({
  id: "reaction-1",
  emoji: "❤️",
  timeMs,
  actorName: "Me",
  actorImage: null,
  own: true,
});

const createActions = () =>
  ({
    surface: "post",
    replyAt: vi.fn(),
    quoteAt: vi.fn(),
    react: vi.fn(),
    unreact: vi.fn(),
  }) satisfies VideoMomentActions;

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (actions: VideoMomentActions) => {
  mounted.push(
    mount(VideoMomentLayerHarness, {
      target: document.body,
      props: { controller: PAUSED_AT_42_7_SECONDS, actions },
      context: adapterContext(),
    }),
  );
  flushSync();

  return document.querySelector<HTMLButtonElement>("button");
};

const renderMarkers = (anchor: Node, slots: () => VideoMomentSlots) => {
  (slots().markers as unknown as (anchor: Node) => void)(anchor);
};

const renderFrameAndOverlay = (anchor: Node, slots: () => VideoMomentSlots) => {
  (slots().frame as unknown as (anchor: Node) => void)(anchor);
  (slots().overlay as unknown as (anchor: Node) => void)(anchor);
};

const renderWithBursts = (actions: VideoMomentActions) => {
  mounted.push(
    mount(VideoMomentLayer, {
      target: document.body,
      props: {
        fileUploadId: "upload-1",
        title: "demo.mp4",
        controller: PAUSED_AT_42_7_SECONDS,
        actions,
        phone: false,
        children: renderFrameAndOverlay as unknown as Snippet<[VideoMomentSlots]>,
      },
      context: adapterContext(),
    }),
  );
  flushSync();

  return document.querySelector<HTMLButtonElement>("button");
};

const renderMarkerPanel = (actions?: VideoMomentActions) => {
  mounted.push(
    mount(VideoMomentLayer, {
      target: document.body,
      props: {
        fileUploadId: "upload-1",
        title: "demo.mp4",
        controller: PAUSED_AT_42_7_SECONDS,
        actions,
        phone: false,
        children: renderMarkers as unknown as Snippet<[VideoMomentSlots]>,
      },
      context: adapterContext(),
    }),
  );
  flushSync();

  return markersPanel.onToggle;
};

afterEach(() => {
  markersPanel.onToggle = undefined;
  markersPanel.markers = undefined;
  bursts.fire.mockClear();
  mounted.splice(0).forEach((component) => {
    void unmount(component);
  });
  document.body.replaceChildren();
});

describe("VideoMomentLayer", () => {
  it("toggles off the own reaction stored in the playhead's second", () => {
    reactions.current = [ownReaction(42_000)];
    const actions = createActions();

    const heart = render(actions);
    expect(heart?.getAttribute("aria-pressed")).toBe("true");

    heart?.click();

    expect(actions.unreact).toHaveBeenCalledWith({
      id: "reaction-1",
      fileUploadId: "upload-1",
      emoji: "❤️",
      source: "overlay_quick",
    });
    expect(actions.react).not.toHaveBeenCalled();
  });

  it("adds a reaction when the own reaction belongs to the next second", () => {
    reactions.current = [ownReaction(43_000)];
    const actions = createActions();

    const heart = render(actions);
    expect(heart?.getAttribute("aria-pressed")).toBe("false");

    heart?.click();

    expect(actions.react).toHaveBeenCalledWith({
      fileUploadId: "upload-1",
      emoji: "❤️",
      timeMs: 42_700,
      source: "overlay_quick",
    });
    expect(actions.unreact).not.toHaveBeenCalled();
  });

  it("adds the panel's emoji at the period time when the member has not reacted", () => {
    reactions.current = [];
    const actions = createActions();

    const onToggle = renderMarkerPanel(actions);
    onToggle?.({ emoji: "🔥", timeMs: 12_000, ownReactionId: null });

    expect(actions.react).toHaveBeenCalledWith({
      fileUploadId: "upload-1",
      emoji: "🔥",
      timeMs: 12_000,
      source: "marker_panel",
    });
    expect(actions.unreact).not.toHaveBeenCalled();
  });

  it("removes the member's own reaction from the panel", () => {
    reactions.current = [ownReaction(12_000)];
    const actions = createActions();

    const onToggle = renderMarkerPanel(actions);
    onToggle?.({ emoji: "❤️", timeMs: 12_000, ownReactionId: "reaction-1" });

    expect(actions.unreact).toHaveBeenCalledWith({
      id: "reaction-1",
      fileUploadId: "upload-1",
      emoji: "❤️",
      source: "marker_panel",
    });
    expect(actions.react).not.toHaveBeenCalled();
  });

  it("passes unloaded actor names through undefined for the marker loading state", () => {
    reactions.current = [
      {
        id: "reaction-unknown",
        emoji: "🔥",
        timeMs: 12_000,
        actorName: undefined,
        actorImage: null,
        own: false,
      },
      ownReaction(13_000),
    ];

    renderMarkerPanel(createActions());

    expect(markersPanel.markers).toMatchObject([
      { id: "reaction-unknown", actorName: undefined, actorImage: null },
      { id: "reaction-1", actorName: "Me", actorImage: null },
    ]);
  });

  it("fires a burst for an added overlay reaction and none for a removed one", () => {
    reactions.current = [];
    const adding = createActions();

    renderWithBursts(adding)?.click();

    expect(adding.react).toHaveBeenCalledOnce();
    expect(bursts.fire).toHaveBeenCalledExactlyOnceWith({ kind: "unicode", value: "❤️" });

    mounted.splice(0).forEach((component) => {
      void unmount(component);
    });
    document.body.replaceChildren();
    bursts.fire.mockClear();
    reactions.current = [ownReaction(42_000)];
    const removing = createActions();

    renderWithBursts(removing)?.click();

    expect(removing.unreact).toHaveBeenCalledOnce();
    expect(bursts.fire).not.toHaveBeenCalled();
  });

  it("renders the adapter's markers read-only when no moment actions are provided", () => {
    reactions.current = [ownReaction(12_000)];

    const onToggle = renderMarkerPanel();

    expect(markersPanel.markers).toStrictEqual([ownReaction(12_000)]);
    expect(onToggle).toBeUndefined();
  });

  it("renders no markers when the adapter has no moment reactions", () => {
    mounted.push(
      mount(VideoMomentLayer, {
        target: document.body,
        props: {
          fileUploadId: "upload-1",
          title: "demo.mp4",
          controller: PAUSED_AT_42_7_SECONDS,
          phone: false,
          children: renderMarkers as unknown as Snippet<[VideoMomentSlots]>,
        },
        context: new Map([
          [VIDEO_ADAPTER_KEY, { ...videoAdapter([]), useMomentReactions: undefined }],
        ]),
      }),
    );
    flushSync();

    expect(markersPanel.markers).toStrictEqual([]);
  });
});
