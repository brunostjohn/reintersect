import type { Attachment } from "svelte/attachments";
import type { PassportCapture, PassportScene, PassportStorySource, StoryMode } from "#types.ts";
import type { StoryClock } from "./types";
import { readoutAt, weekIndexAt } from "#model/series.ts";
import { storyInput } from "./input";
import { initialStoryState, isPlaying, reduceStory, StoryEffect, StoryEvent } from "./machine";
import { buildSegments } from "./segments";

const MAX_TICK_MS = 100;

const browserClock: StoryClock = {
  now: () => performance.now(),
  frame: (callback) => {
    const handle = requestAnimationFrame(callback);

    return () => cancelAnimationFrame(handle);
  },
  delay: (callback, ms) => {
    const handle = window.setTimeout(callback, ms);

    return () => window.clearTimeout(handle);
  },
};

const graphSizeOf = (count: number) => {
  if (count < 100) return "under_100";
  if (count < 500) return "under_500";
  if (count < 2000) return "under_2000";

  return "over_2000";
};

export interface StoryControllerOptions {
  readonly scene: PassportScene;
  readonly reducedMotion: () => boolean;
  readonly source: PassportStorySource;
  readonly capture: PassportCapture;
  readonly landedMs: () => number;
  readonly requestFrame: () => void;
  readonly initialMode?: StoryMode;
  readonly clock?: StoryClock;
}

export class StoryController {
  readonly scene: PassportScene;
  readonly reducedMotion: boolean;
  readonly segments: ReturnType<typeof buildSegments>;
  readonly attach: Attachment<HTMLElement>;
  readonly #options: StoryControllerOptions;
  readonly #clock: StoryClock;
  #state = $state.raw(initialStoryState("story"));
  readonly #index = $derived(this.#state.index);
  readonly #mode = $derived(this.#state.mode);
  readonly #elapsedMs = $derived(this.#state.elapsedMs);
  readonly #paused = $derived(this.#state.paused);
  readonly #held = $derived(this.#state.held);
  readonly #playing = $derived(isPlaying(this.#state));
  readonly #segment;
  readonly #progress;
  readonly #storyTimeMs;
  readonly #readout;
  readonly #weekStartMs;
  #started = false;
  #destroyed = false;
  #lastFrameAt: number | null = null;
  #cancelFrame: (() => void) | null = null;

  constructor(options: StoryControllerOptions) {
    this.scene = options.scene;
    this.reducedMotion = options.reducedMotion();
    this.segments = buildSegments(options.scene);
    this.#options = options;
    this.#clock = options.clock ?? browserClock;
    this.#state = initialStoryState(options.initialMode ?? "story");
    this.#segment = $derived(this.#mode === "story" ? this.segments[this.#index] : null);
    this.#progress = $derived(
      this.#segment === null ? 1 : Math.min(1, this.#elapsedMs / this.#segment.durationMs),
    );
    this.#storyTimeMs = $derived(
      this.#segment?.kind === "time_lapse" ? options.landedMs() : this.scene.endMs,
    );
    this.#readout = $derived(readoutAt(this.scene, this.#storyTimeMs));
    this.#weekStartMs = $derived(
      this.scene.weeks[weekIndexAt(this.scene.weeks, this.#storyTimeMs)],
    );
    this.attach = storyInput({
      clock: this.#clock,
      active: () => this.#state.mode === "story",
      send: (event) => this.#send(event),
    });
  }

  get mode() {
    return this.#mode;
  }

  get index() {
    return this.#index;
  }

  get segment() {
    return this.#segment;
  }

  get elapsedMs() {
    return this.#elapsedMs;
  }

  get progress() {
    return this.#progress;
  }

  get paused() {
    return this.#paused;
  }

  get held() {
    return this.#held;
  }

  get playing() {
    return this.#playing;
  }

  get storyTimeMs() {
    return this.#storyTimeMs;
  }

  get readout() {
    return this.#readout;
  }

  get weekStartMs() {
    return this.#weekStartMs;
  }

  start = () => {
    if (this.#started || this.#destroyed) return;

    this.#started = true;
    this.#schedule();
  };

  next = () => this.#send(StoryEvent.Next());

  prev = () => this.#send(StoryEvent.Prev());

  togglePause = () => this.#send(StoryEvent.TogglePause());

  skip = () => this.#send(StoryEvent.Skip());

  explore = () => this.#send(StoryEvent.Explore());

  backToCover = () => this.#send(StoryEvent.BackToCover());

  destroy = () => {
    this.#destroyed = true;
    this.#cancelFrame?.();
    this.#cancelFrame = null;
  };

  #send(event: StoryEvent) {
    this.#dispatch(event);
    this.#schedule();
  }

  #dispatch(event: StoryEvent) {
    const before = this.#state;
    const { state, effects } = reduceStory({ segments: this.segments, state: before, event });

    if (state !== before) this.#state = state;

    for (const effect of effects) this.#report(effect);
  }

  #report(effect: StoryEffect) {
    try {
      StoryEffect.$match(effect, {
        Started: () =>
          this.#options.capture("passport_story_started", {
            source: this.#options.source,
            chapter_count: this.segments.length - 1,
            graph_size: graphSizeOf(this.scene.count),
          }),
        Completed: ({ endedBy, lastSegment, durationMs }) =>
          this.#options.capture("passport_story_completed", {
            ended_by: endedBy,
            last_segment: lastSegment,
            duration_ms: durationMs,
          }),
      });
    } catch {
      return;
    }
  }

  #schedule() {
    if (this.#cancelFrame !== null || this.#destroyed) return;

    this.#cancelFrame = this.#clock.frame(this.#frame);
  }

  #frame = () => {
    const now = this.#clock.now();
    const dtMs = this.#lastFrameAt === null ? 0 : Math.min(MAX_TICK_MS, now - this.#lastFrameAt);

    this.#cancelFrame = null;
    this.#lastFrameAt = now;

    if (this.#started) this.#dispatch(StoryEvent.Tick({ dtMs }));

    this.#options.requestFrame();

    if (isPlaying(this.#state)) {
      this.#schedule();

      return;
    }

    this.#lastFrameAt = null;
  };
}
