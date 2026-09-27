import type { Attachment } from "svelte/attachments";
import type { VideoSeekOptions } from "./types.ts";
import { untrack } from "svelte";

const HAVE_METADATA = 1;

const SWALLOWED_PLAY_ERRORS = new Set(["NotAllowedError", "AbortError"]);

interface PendingSeek {
  ms: number;
  play: boolean;
}

const secondsToMs = (seconds: number) =>
  Number.isFinite(seconds) ? Math.round(seconds * 1000) : 0;

export class VideoController {
  #currentTimeMs = $state(0);
  #durationMs = $state(0);
  #paused = $state(true);
  #ended = $state(false);
  #seeking = $state(false);
  #ready = $state(false);
  #root = $state.raw<HTMLVideoElement | null>(null);
  #pendingSeek: PendingSeek | null = null;
  #firstPlayListeners = new Set<() => void>();
  #played = false;

  get currentTimeMs() {
    return this.#currentTimeMs;
  }

  get durationMs() {
    return this.#durationMs;
  }

  get paused() {
    return this.#paused;
  }

  get ended() {
    return this.#ended;
  }

  get seeking() {
    return this.#seeking;
  }

  get ready() {
    return this.#ready;
  }

  get root(): HTMLElement | null {
    return this.#root;
  }

  get media() {
    return this.#root;
  }

  attach: Attachment<HTMLVideoElement> = (element) =>
    untrack(() => {
      const frame: { id: number | null } = { id: null };

      const syncTime = () => {
        frame.id = null;
        this.#currentTimeMs = secondsToMs(element.currentTime);
      };

      const syncFlags = () => {
        this.#paused = element.paused;
        this.#ended = element.ended;
      };

      const onTimeUpdate = () => {
        if (frame.id !== null) return;
        frame.id = requestAnimationFrame(syncTime);
      };

      const onDurationChange = () => {
        this.#durationMs = secondsToMs(element.duration);
      };

      const onLoadedMetadata = () => {
        onDurationChange();
        this.#ready = true;
        this.#flushPendingSeek();
      };

      const onEmptied = () => {
        this.#ready = false;
        syncFlags();
      };

      const onPlay = () => {
        syncFlags();
        this.#notifyFirstPlay();
      };

      const onPause = () => {
        syncFlags();
      };

      const onEnded = () => {
        this.#ended = true;
        this.#paused = true;
      };

      const onSeeking = () => {
        this.#seeking = true;
        syncFlags();
      };

      const onSeeked = () => {
        this.#seeking = false;
        syncFlags();
        syncTime();
      };

      const listeners = {
        durationchange: onDurationChange,
        emptied: onEmptied,
        ended: onEnded,
        loadedmetadata: onLoadedMetadata,
        pause: onPause,
        play: onPlay,
        seeked: onSeeked,
        seeking: onSeeking,
        timeupdate: onTimeUpdate,
      };

      for (const [type, listener] of Object.entries(listeners)) {
        element.addEventListener(type, listener);
      }

      this.#root = element;
      syncFlags();
      this.#seeking = element.seeking;
      this.#currentTimeMs = secondsToMs(element.currentTime);
      this.#durationMs = secondsToMs(element.duration);
      this.#ready = element.readyState >= HAVE_METADATA;
      this.#flushPendingSeek();

      return () =>
        untrack(() => {
          for (const [type, listener] of Object.entries(listeners)) {
            element.removeEventListener(type, listener);
          }

          if (frame.id !== null) cancelAnimationFrame(frame.id);
          this.#root = null;
          this.#ready = false;
        });
    });

  seekTo = (ms: number, { play = false }: VideoSeekOptions = {}) => {
    this.#pendingSeek = { ms: Math.max(0, ms), play };
    untrack(() => this.#flushPendingSeek());
  };

  play = async () => {
    const element = this.#root;
    if (!element) return false;

    try {
      await element.play();
      return true;
    } catch (error) {
      if (error instanceof DOMException && SWALLOWED_PLAY_ERRORS.has(error.name)) return false;
      throw error;
    }
  };

  pause = () => {
    this.#root?.pause();
  };

  toggle = async () => {
    if (!this.#root?.paused) {
      this.pause();
      return false;
    }

    return await this.play();
  };

  onFirstPlay = (callback: () => void) => {
    if (this.#played) return () => {};

    this.#firstPlayListeners.add(callback);

    return () => {
      this.#firstPlayListeners.delete(callback);
    };
  };

  #notifyFirstPlay() {
    if (this.#played) return;

    this.#played = true;
    const listeners = [...this.#firstPlayListeners];
    this.#firstPlayListeners.clear();

    for (const listener of listeners) listener();
  }

  #flushPendingSeek() {
    const element = this.#root;
    const pending = this.#pendingSeek;
    if (!(element && pending && this.#ready)) return;

    this.#pendingSeek = null;
    element.currentTime = pending.ms / 1000;
    this.#currentTimeMs = pending.ms;
    if (pending.play) void this.play();
  }
}
