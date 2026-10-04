import type { VideoPhase, VideoTokens } from "@reintersect/ui/video-player";
import type { ReactiveQueryStatus } from "#svelte/adapters/reactiveQuery.ts";
import type { VideoPlayerController } from "./playerController.svelte.ts";
import { parseAspectRatio } from "@reintersect/tiptap/isomorphic";
import { untrack } from "svelte";
import { NO_VIDEO_DATA, useVideoAdapter } from "./adapter.ts";

const PHASE_WITHOUT_DATA = {
  loading: "pending",
  incomplete: "pending",
  complete: "unavailable",
  notFound: "unavailable",
  error: "unavailable",
} as const satisfies Record<ReactiveQueryStatus, VideoPhase>;

const MS_PER_SECOND = 1000;

interface PlaybackTokensOptions {
  latest: () => VideoTokens | null;
  controller: VideoPlayerController;
  onMediaError: () => void;
}

class PlaybackTokens {
  #applied = $state<string | null>(null);
  #mediaFailed = $state(false);
  readonly #latest: () => VideoTokens | null;
  readonly #controller: VideoPlayerController;

  constructor({ latest, controller, onMediaError }: PlaybackTokensOptions) {
    this.#latest = latest;
    this.#controller = controller;
    this.#applied = untrack(latest)?.playback ?? null;

    $effect(() => {
      const { media } = controller;
      if (!media) return;

      const onError = () => {
        this.#mediaFailed = true;
        onMediaError();
      };

      media.addEventListener("error", onError);

      return () => media.removeEventListener("error", onError);
    });

    $effect(() => {
      const next = latest()?.playback;
      const failed = this.#mediaFailed;

      if (next === undefined || next === this.#applied) return;

      untrack(() => this.#swap(next, failed));
    });
  }

  get current() {
    const latest = this.#latest();
    const applied = this.#applied;

    return latest && applied !== null ? { ...latest, playback: applied } : null;
  }

  #swap(next: string, failed: boolean) {
    const { media } = this.#controller;
    const loaded = this.#applied !== null && media !== null && media.readyState > 0;

    if (loaded && !failed) return;

    if (loaded) {
      const restore = { ms: Math.round(media.currentTime * MS_PER_SECOND), play: !media.paused };

      media.addEventListener(
        "loadedmetadata",
        () => this.#controller.seekFrom(null, restore.ms, { play: restore.play }),
        { once: true },
      );
    }

    this.#applied = next;
    this.#mediaFailed = false;
  }
}

export interface VideoAssetOptions {
  fileUploadId: () => string;
  title: () => string;
  aspectRatio: () => string | null;
  durationMs: () => number | null;
  controller: VideoPlayerController;
}

export const useVideoAsset = ({
  fileUploadId,
  title,
  aspectRatio,
  durationMs,
  controller,
}: VideoAssetOptions) => {
  const adapter = useVideoAdapter();
  const asset =
    adapter?.useAsset(() => ({ fileUploadId: fileUploadId(), title: title() })) ?? NO_VIDEO_DATA;

  const phase = $derived<VideoPhase>(asset.current?.status ?? PHASE_WITHOUT_DATA[asset.status]);

  const playback =
    adapter?.usePlayback(() => ({ fileUploadId: fileUploadId(), enabled: phase === "ready" })) ??
    NO_VIDEO_DATA;
  const tokens = new PlaybackTokens({
    latest: () => playback.current?.tokens ?? null,
    controller,
    onMediaError: () => playback.refresh(),
  });

  const ratio = $derived(parseAspectRatio(aspectRatio() ?? asset.current?.aspectRatio ?? null));
  const duration = $derived(durationMs() ?? asset.current?.durationMs ?? null);
  const transcriptReady = $derived(
    adapter?.useTranscript !== undefined && asset.current?.transcriptStatus === "Ready",
  );

  return {
    get phase() {
      return phase;
    },
    get posterUrl() {
      return asset.current?.posterUrl ?? null;
    },
    get blurhash() {
      return asset.current?.blurhash ?? null;
    },
    get aspectRatio() {
      return ratio;
    },
    get durationMs() {
      return duration;
    },
    get playbackId() {
      return playback.current?.playbackId ?? asset.current?.playbackId ?? null;
    },
    get tokens() {
      return tokens.current;
    },
    get transcriptReady() {
      return transcriptReady;
    },
  };
};
