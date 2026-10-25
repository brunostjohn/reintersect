import type { SceneCoordinator, SceneTimeline } from "$lib/components/scenes/types";
import type { ScenePlayback } from "./types";
import { untrack } from "svelte";
import { captureSceneReached } from "$lib/analytics/landing-events";
import { beatIndexAt, settledElapsedAt } from "./beats";
import { createScenePlayback } from "./playback";

const CUT_DIP_MS = 160;
const CUT_DIP_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";

export interface ScenePlayerSource {
  readonly timeline: SceneTimeline<unknown>;
  readonly onFinished: (() => void) | undefined;
}

interface RegisterOptions {
  element: HTMLElement;
  coordinator: SceneCoordinator | undefined;
  minVisibility?: number;
}

export class ScenePlayer {
  readonly #source: ScenePlayerSource;
  #elapsedMs = $state(0);
  #started = $state(false);
  #completed = $state(false);
  #manualPaused = $state(false);
  #active = $state(false);
  #reducedMotion = $state(false);
  #settledBeat = $state<number | null>(null);
  #snap = $state(0);
  #coordinator: SceneCoordinator | undefined;
  #element: HTMLElement | undefined;
  #playback: ScenePlayback | undefined;
  #playbackDuration = -1;

  readonly #playing = $derived(
    this.#active &&
      this.#started &&
      !(this.#completed || this.#manualPaused || this.#reducedMotion),
  );
  readonly #status = $derived.by(() => {
    if (this.#reducedMotion || this.#completed) return "finished" as const;
    if (this.#playing) return "playing" as const;
    if (this.#manualPaused || (this.#started && this.#elapsedMs > 0)) return "paused" as const;

    return "ready" as const;
  });
  readonly #displayElapsed = $derived.by(() => {
    const { beats, durationMs, posterMs } = this.#source.timeline;
    if (this.#reducedMotion) {
      if (this.#settledBeat === null && posterMs !== undefined) return posterMs;

      return settledElapsedAt({ beats, index: this.#settledBeat ?? beats.length - 1, durationMs });
    }

    return this.#elapsedMs;
  });
  readonly #currentBeat = $derived.by(() => {
    const { beats } = this.#source.timeline;
    if (this.#reducedMotion) return this.#settledBeat ?? beats.length - 1;

    return beatIndexAt(beats, this.#displayElapsed);
  });

  constructor(source: ScenePlayerSource) {
    this.#source = source;
  }

  get elapsedMs() {
    return this.#displayElapsed;
  }

  get playing() {
    return this.#playing;
  }

  get status() {
    return this.#status;
  }

  get snap() {
    return this.#snap;
  }

  get reducedMotion() {
    return this.#reducedMotion;
  }

  get currentBeat() {
    return this.#currentBeat;
  }

  get #timeline() {
    return untrack(() => this.#source.timeline);
  }

  register({ element, coordinator, minVisibility }: RegisterOptions) {
    this.#element = element;
    this.#coordinator = coordinator;
    if (!coordinator) return;

    return untrack(() => {
      const unregister = coordinator.register({
        id: this.#timeline.id,
        element,
        minVisibility,
        onActive: (active) => this.#handleActive(active),
        onReset: () => this.#reset(),
      });
      this.#sync();

      return () => {
        unregister();
        if (this.#coordinator === coordinator) this.#coordinator = undefined;
      };
    });
  }

  drive() {
    const playing = this.#playing;

    untrack(() => this.#apply(playing));
  }

  setReducedMotion(reducedMotion: boolean) {
    this.#reducedMotion = reducedMotion;
    if (!(reducedMotion && this.#started) || this.#completed) return;

    this.#playback?.pause();
    this.#completed = true;
    this.#sync();
  }

  toggle() {
    if (this.#reducedMotion) return;
    if (this.#playing) {
      this.#manualPaused = true;
      this.#sync();
      return;
    }
    if (this.#completed) {
      this.replay();
      return;
    }

    this.#manualPaused = false;
    if (!this.#started) this.#start();
    this.#claim();
  }

  replay() {
    if (this.#reducedMotion) {
      this.#settledBeat = 0;
      return;
    }

    const first = !this.#started;
    this.#manualPaused = false;
    this.#started = true;
    this.#completed = false;
    this.#seekTo(0);
    this.#cut();
    if (first) this.#reach();
    this.#claim();
  }

  seek(index: number) {
    const beat = this.#timeline.beats[index];
    if (!beat) return;
    if (this.#reducedMotion) {
      this.#settledBeat = index;
      return;
    }

    const first = !this.#started;
    this.#started = true;
    this.#completed = false;
    this.#seekTo(beat.at);
    this.#cut();
    if (first) this.#reach();
    if (this.#manualPaused) {
      this.#sync();
      return;
    }

    this.#claim();
  }

  destroy() {
    this.#playback?.destroy();
    this.#playback = undefined;
  }

  #handleActive(active: boolean) {
    this.#active = active;
    if (!active) return;
    if (this.#reducedMotion) {
      queueMicrotask(() => this.#settleReducedMotion());
      return;
    }
    if (!this.#started) this.#start();
  }

  #settleReducedMotion() {
    this.#reach();
    if (this.#completed) return;

    this.#completed = true;
    this.#sync();
  }

  #start() {
    this.#started = true;
    this.#completed = false;
    this.#seekTo(0);
    this.#reach();
  }

  #reset() {
    if (!this.#started) return;

    this.#playback?.restart();
    this.#elapsedMs = 0;
    this.#started = false;
    this.#completed = false;
    this.#snap += 1;
  }

  #finish() {
    this.#completed = true;
    this.#sync();
    untrack(() => this.#source.onFinished)?.();
  }

  #apply(playing: boolean) {
    if (!playing) {
      this.#playback?.pause();
      return;
    }

    this.#ensurePlayback().play();
  }

  #ensurePlayback() {
    const { durationMs } = this.#timeline;
    if (this.#playback && this.#playbackDuration === durationMs) return this.#playback;

    this.#playback?.destroy();
    this.#playbackDuration = durationMs;
    this.#playback = createScenePlayback({
      durationMs,
      elapsedMs: this.#elapsedMs,
      onUpdate: (elapsedMs) => {
        this.#elapsedMs = elapsedMs;
      },
      onComplete: () => this.#finish(),
    });
    return this.#playback;
  }

  #seekTo(elapsedMs: number) {
    this.#elapsedMs = elapsedMs;
    this.#playback?.seek(elapsedMs);
  }

  #cut() {
    this.#snap += 1;
    this.#element?.animate?.([{ opacity: 0.35 }, { opacity: 1 }], {
      duration: CUT_DIP_MS,
      easing: CUT_DIP_EASING,
    });
  }

  #reach() {
    captureSceneReached({ scene: this.#timeline.id });
  }

  #claim() {
    const coordinator = this.#coordinator;
    if (!coordinator) {
      this.#active = true;
      return;
    }

    this.#sync();
    coordinator.replay(this.#timeline.id);
  }

  #sync() {
    untrack(() =>
      this.#coordinator?.update(this.#timeline.id, {
        manualPaused: this.#manualPaused,
        completed: this.#completed,
      }),
    );
  }
}
