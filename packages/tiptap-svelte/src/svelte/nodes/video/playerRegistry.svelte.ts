import type {
  VideoPlayerHandle,
  VideoPlayerRegistration,
  VideoRegistrySeekOptions,
} from "./types.ts";
import { getContext, setContext, untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";

export const PENDING_VIDEO_SEEK_TTL_MS = 30_000;

interface PendingSeek {
  ms: number;
  expiresAt: number;
}

const byDocumentOrder = (left: VideoPlayerHandle, right: VideoPlayerHandle) =>
  // biome-ignore lint/suspicious/noBitwiseOperators: DOM position is a bitmask.
  left.root.compareDocumentPosition(right.root) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;

const newestInteraction = (latest: VideoPlayerHandle, handle: VideoPlayerHandle) =>
  handle.lastInteractedAt > latest.lastInteractedAt ? handle : latest;

const scrollBehavior = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

export class VideoPlayerRegistry {
  #handles = new SvelteMap<string, ReadonlyArray<VideoPlayerHandle>>();
  #pendingSeeks = new Map<string, PendingSeek>();

  register = (assetId: string, { controller, root }: VideoPlayerRegistration) =>
    untrack(() => {
      const handle: VideoPlayerHandle = { controller, root, lastInteractedAt: 0 };
      this.#handles.set(assetId, [...(this.#handles.get(assetId) ?? []), handle]);

      const pending = this.#takePendingSeek(assetId);
      if (pending) {
        root.scrollIntoView({ block: "center" });
        controller.seekFrom("permalink", pending.ms, { play: false });
      }

      return () =>
        untrack(() => {
          const remaining = (this.#handles.get(assetId) ?? []).filter(
            (entry) => entry.controller !== controller,
          );

          if (remaining.length === 0) this.#handles.delete(assetId);
          else this.#handles.set(assetId, remaining);
        });
    });

  has = (assetId: string) => this.#handles.has(assetId);

  seekTo = (assetId: string, ms: number, { play = true, source }: VideoRegistrySeekOptions) => {
    const handle = this.#pick(assetId);
    if (!handle) return false;

    handle.root.scrollIntoView({ block: "center", behavior: scrollBehavior() });
    handle.controller.seekFrom(source, ms, { play });
    return true;
  };

  scrollTo = (assetId: string) => {
    const handle = this.#pick(assetId);
    if (!handle) return false;

    handle.root.scrollIntoView({ block: "center", behavior: scrollBehavior() });
    return true;
  };

  requestSeek = (assetId: string, ms: number) => {
    if (this.seekTo(assetId, ms, { play: false, source: "permalink" })) return;

    this.#pendingSeeks.set(assetId, { ms, expiresAt: Date.now() + PENDING_VIDEO_SEEK_TTL_MS });
  };

  touch = (assetId: string, root: HTMLElement) => {
    const handles = this.#handles.get(assetId);
    if (!handles?.some((handle) => handle.root === root)) return;

    const lastInteractedAt = Date.now();
    this.#handles.set(
      assetId,
      handles.map((handle) => (handle.root === root ? { ...handle, lastInteractedAt } : handle)),
    );
  };

  #pick(assetId: string) {
    const handles = this.#handles.get(assetId) ?? [];
    const touched = handles.filter((handle) => handle.lastInteractedAt > 0);

    if (touched.length > 0) return touched.reduce(newestInteraction);
    return [...handles].sort(byDocumentOrder)[0];
  }

  #takePendingSeek(assetId: string) {
    const pending = this.#pendingSeeks.get(assetId);
    this.#pendingSeeks.delete(assetId);

    return pending && pending.expiresAt > Date.now() ? pending : undefined;
  }
}

const VIDEO_PLAYER_REGISTRY_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/video-player-registry",
);

export const provideVideoPlayerRegistry = () =>
  setContext(VIDEO_PLAYER_REGISTRY_KEY, new VideoPlayerRegistry());

export const useVideoPlayerRegistry = () =>
  getContext<VideoPlayerRegistry | undefined>(VIDEO_PLAYER_REGISTRY_KEY);
