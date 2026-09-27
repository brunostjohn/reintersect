import type { VideoTokens } from "@reintersect/ui/video-player";
import type { VideoPlayerController } from "./playerController.svelte.ts";
import { parseAspectRatio, VIDEO_MAX_WIDTH } from "@reintersect/tiptap/isomorphic";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { createQuery } from "@tanstack/svelte-query";
import { untrack } from "svelte";
import {
  attachmentImageSizes,
  buildAttachmentPictureSources,
  PHONE_IMAGE_COLUMN,
} from "#svelte/nodes/image/pictureSources.ts";
import { useVideoAdapter } from "./adapter.ts";
import { usePlayback, videoPlaybackQueryOptions } from "./usePlayback.svelte.ts";

const STATUS_PHASES = {
  Uploading: "uploading",
  Preparing: "preparing",
  Ready: "ready",
  Errored: "errored",
} as const;

const POSTER_SIZES = attachmentImageSizes({
  column: PHONE_IMAGE_COLUMN,
  slotWidth: VIDEO_MAX_WIDTH,
});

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
  const asset = useZeroQuery(() =>
    queries.videoAssets.byFileUploadId({ fileUploadId: fileUploadId() }),
  );
  const probe = createQuery(() => ({
    ...videoPlaybackQueryOptions(adapter, fileUploadId()),
    enabled: asset.notFound,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  }));
  const row = $derived(asset.current);

  const phase = $derived.by(() => {
    if (row) return STATUS_PHASES[row.status];
    if (asset.error) return "unavailable";
    if (!asset.notFound) return "pending";
    if (probe.data) return "preparing";

    return probe.isError ? "unavailable" : "pending";
  });

  const playback = usePlayback(fileUploadId, () => phase === "ready");
  const tokens = new PlaybackTokens({
    latest: () => playback.data?.tokens ?? null,
    controller,
    onMediaError: () => void playback.refetch(),
  });

  const posterUrl = $derived.by(() => {
    const upload = row?.fileUpload;
    if (upload?.transformStatus !== "Completed") return null;

    return buildAttachmentPictureSources({
      fileUploadId: fileUploadId(),
      title: title(),
      width: upload.width,
      animated: false,
      sizes: POSTER_SIZES,
    }).src;
  });

  const ratio = $derived(parseAspectRatio(aspectRatio() ?? row?.aspectRatio ?? null));
  const duration = $derived(durationMs() ?? row?.durationMs ?? null);

  return {
    get phase() {
      return phase;
    },
    get posterUrl() {
      return posterUrl;
    },
    get blurhash() {
      return row?.fileUpload?.blurhash ?? null;
    },
    get aspectRatio() {
      return ratio;
    },
    get durationMs() {
      return duration;
    },
    get playbackId() {
      return playback.data?.playbackId ?? row?.playbackId ?? null;
    },
    get tokens() {
      return tokens.current;
    },
    get transcriptReady() {
      return row?.transcriptStatus === "Ready";
    },
  };
};
