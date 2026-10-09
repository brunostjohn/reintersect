import type { Viewport } from "#geometry/types.ts";
import type { MapFocusFrame, MapFrame, MapView } from "#render/frame.ts";
import type { PassportScene } from "#types.ts";
import type { PoseTween, StoryPose, TweenClock } from "./storyCamera";
import type { PanelBox, StoryCue } from "./types";
import { mapFit } from "#map/view.ts";
import { GROW_MS, INTRO_END_MS, REDUCED_INTRO_MS } from "#model/intro.ts";
import { countAtOrBefore } from "#model/series.ts";
import { lerp } from "#render/map/curves.ts";
import { createStoryShots, entryTween, tweenPose, tweenProgress } from "./storyCamera";
import { cueEntered, lookKindOf, overlayOf, STORY_CUES } from "./storyCue";
import { StoryLook } from "./storyLook";

export interface StoryDirectorOptions {
  readonly scene: PassportScene;
  readonly reducedMotion: () => boolean;
}

export interface StoryStepInput {
  readonly nowMs: number;
  readonly dtMs: number;
  readonly viewport: Viewport;
  readonly cue: StoryCue;
  readonly panel: PanelBox | null;
}

interface EntryOptions {
  readonly cue: StoryCue;
  readonly to: StoryPose;
  readonly nowMs: number;
}

interface ShownPose {
  readonly pose: StoryPose;
  readonly fit: number;
}

const COVER_INTRO_MS = INTRO_END_MS + 2000;

const COVER_SHOWN_AT = 0.55;

const ZOOM_VELOCITY_BLEND = 0.35;

const MOVED = { centre: 1e-6, zoom: 1e-5, offsetPx: 1e-3 };

const NO_FOCUS: MapFocusFrame = { shown: null, amount: 0, keep: null, sinceMs: 0 };

const movedFrom = (shown: ShownPose | null, { pose, fit }: ShownPose) =>
  shown === null ||
  shown.fit !== fit ||
  Math.abs(pose.x - shown.pose.x) > MOVED.centre ||
  Math.abs(pose.y - shown.pose.y) > MOVED.centre ||
  Math.abs(pose.z - shown.pose.z) > MOVED.zoom ||
  Math.abs(pose.ox - shown.pose.ox) > MOVED.offsetPx ||
  Math.abs(pose.oy - shown.pose.oy) > MOVED.offsetPx;

export class StoryDirector {
  readonly #scene: PassportScene;
  readonly #reducedMotion: () => boolean;
  readonly #target: ReturnType<typeof createStoryShots>;
  readonly #look: StoryLook;
  readonly #landing: Float64Array;
  #cue: StoryCue | null = null;
  #pose: StoryPose | null = null;
  #tween: PoseTween | null = null;
  #reduced = false;
  #introMs = 0;
  #chapterMs = 0;
  #coverAtMs = 0;
  #lastZ: number | null = null;
  #zoomVelocity = 0;
  #shown: ShownPose | null = null;
  #landed = -1;

  #landedMs = $state(0);
  #coverShown = $state(false);
  #handedOff = $state(false);

  constructor({ scene, reducedMotion }: StoryDirectorOptions) {
    const { mine, landAtMs } = scene.world;

    this.#scene = scene;
    this.#reducedMotion = reducedMotion;
    this.#target = createStoryShots(scene);
    this.#look = new StoryLook(scene);
    this.#landing = Float64Array.from(mine, (node) => landAtMs[node] + GROW_MS).sort();
    this.#syncLanded();
  }

  get landedMs() {
    return this.#landedMs;
  }

  get coverShown() {
    return this.#coverShown;
  }

  get handedOff() {
    return this.#handedOff;
  }

  get settled() {
    return this.#tween === null;
  }

  isAnimating() {
    return (
      this.#tween?.clock === "wall" ||
      this.#look.settling ||
      (this.#cue?.mode === "cover" && !this.#coverShown)
    );
  }

  handOff() {
    this.#handedOff = true;
  }

  seed({ x, y, z }: MapView) {
    this.#pose = { x, y, z, ox: 0, oy: 0 };
    this.#tween = null;
    this.#cue = STORY_CUES.explore;
    this.#lastZ = z;
    this.#handedOff = false;
  }

  step({ nowMs, dtMs, viewport, cue, panel }: StoryStepInput) {
    const to = this.#target({ cue, viewport, panel });

    this.#reduced = this.#reducedMotion();

    if (cueEntered(this.#cue, cue)) this.#enter({ cue, to, nowMs });

    this.#cue = cue;
    this.#advanceIntro(cue, dtMs);
    this.#look.step({
      dtMs,
      overlay: overlayOf(cue),
      elapsedMs: cue.mode === "story" ? cue.elapsedMs : 0,
      reduced: this.#reduced,
    });

    const pose = this.#stepPose(to, {
      wall: nowMs,
      chapter: cue.mode === "story" ? cue.elapsedMs : nowMs,
    });

    this.#syncLanded();
    this.#syncCover(cue, nowMs);

    return this.#frame(pose, { nowMs, dtMs, viewport });
  }

  #enter({ cue, to, nowMs }: EntryOptions) {
    const pose = this.#pose;

    this.#tween = entryTween({ cue, pose, to, nowMs, reduced: this.#reduced });
    this.#look.set(lookKindOf(cue), this.#reduced || pose === null);
    this.#chapterMs = 0;

    if (cue.mode === "story" && cue.segment.kind === "time_lapse") this.#introMs = 0;
    if (cue.mode !== "cover") return;

    this.#introMs = Math.max(this.#introMs, COVER_INTRO_MS);
    this.#coverAtMs =
      this.#tween === null ? nowMs : this.#tween.startMs + COVER_SHOWN_AT * this.#tween.durMs;
  }

  #advanceIntro(cue: StoryCue, dtMs: number) {
    if (this.#reduced) {
      this.#introMs = REDUCED_INTRO_MS;
      return;
    }

    if (cue.mode === "story") {
      this.#introMs += Math.max(0, cue.elapsedMs - this.#chapterMs);
      this.#chapterMs = cue.elapsedMs;
      return;
    }

    if (cue.mode === "cover") this.#introMs += dtMs;
  }

  #stepPose(to: StoryPose, clockMs: Readonly<Record<TweenClock, number>>) {
    const tween = this.#tween;

    if (tween === null) {
      this.#pose = to;
      return to;
    }

    const progress = tweenProgress(tween, clockMs[tween.clock]);
    const pose = tweenPose({ tween, to, progress });

    if (progress >= 1) this.#tween = null;

    this.#pose = pose;

    return pose;
  }

  #syncLanded() {
    const landed = countAtOrBefore(this.#landing, this.#introMs);

    if (landed === this.#landed) return;

    this.#landed = landed;
    this.#landedMs = this.#landedTime(landed);
  }

  #landedTime(landed: number) {
    const { world, endMs, bearer, firstSeenMs } = this.#scene;

    if (landed >= world.mine.length) return endMs;
    if (landed === 0) return bearer.joinedAtMs;

    return firstSeenMs[world.mine[landed - 1]];
  }

  #syncCover(cue: StoryCue, nowMs: number) {
    const shown = cue.mode === "cover" && nowMs >= this.#coverAtMs;

    if (shown !== this.#coverShown) this.#coverShown = shown;
  }

  #frame(pose: StoryPose, { nowMs, dtMs, viewport }: Omit<StoryStepInput, "cue" | "panel">) {
    const shown = { pose, fit: mapFit(viewport) };
    const moved = movedFrom(this.#shown, shown);

    if (dtMs > 0 && this.#lastZ !== null) {
      const rate = Math.log(pose.z / this.#lastZ) / (dtMs / 1000);

      this.#zoomVelocity = lerp({ from: this.#zoomVelocity, to: rate, t: ZOOM_VELOCITY_BLEND });
    }

    if (moved) this.#shown = shown;

    this.#lastZ = pose.z;

    return {
      view: { x: pose.x, y: pose.y, z: pose.z },
      fit: shown.fit,
      nowMs,
      dtMs,
      introMs: this.#introMs,
      zoomVelocity: this.#zoomVelocity,
      moved,
      focus: NO_FOCUS,
      look: this.#look.look(pose.ox, pose.oy),
    } satisfies MapFrame;
  }
}
