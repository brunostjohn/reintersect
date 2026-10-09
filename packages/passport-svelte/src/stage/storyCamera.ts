import type { Viewport } from "#geometry/types.ts";
import type { StorySegmentKind } from "#story/types.ts";
import type { PassportScene } from "#types.ts";
import type { PanelBox, StoryCue } from "./types";
import { Array, Match, Number, Option } from "effect";
import { mapFit } from "#map/view.ts";
import { BAND_SELF } from "#model/constants.ts";
import { clampUnit, easeInOutCubic, lerp } from "#render/map/curves.ts";
import { RING_RADIUS } from "#render/map/ring.ts";
import { STORY_PEOPLE_LISTED } from "#story/timing.ts";

export interface StoryPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly ox: number;
  readonly oy: number;
}

export type TweenClock = "wall" | "chapter";

export interface PoseTween {
  readonly from: (to: StoryPose) => StoryPose;
  readonly startMs: number;
  readonly durMs: number;
  readonly slideFrom: number;
  readonly clock: TweenClock;
}

type RestKind = "story" | "cover";

interface RestPoseOptions {
  readonly viewport: Viewport;
  readonly panel: PanelBox | null;
  readonly kind: RestKind;
}

interface ShotOptions {
  readonly cue: StoryCue;
  readonly viewport: Viewport;
  readonly panel: PanelBox | null;
}

interface EntryTweenOptions {
  readonly cue: StoryCue;
  readonly pose: StoryPose | null;
  readonly to: StoryPose;
  readonly nowMs: number;
  readonly reduced: boolean;
}

interface TweenPoseOptions {
  readonly tween: PoseTween;
  readonly to: StoryPose;
  readonly progress: number;
}

const DESKTOP_MIN_WIDTH_PX = 720;

const NO_PANEL_Z = 0.9;

const PHONE = { top: 64, panelGap: 12, minHeight: 120, side: 20, ringPad: 18, minZ: 0.45, maxZ: 1 };

const DESKTOP = { panelGap: 24, right: 16, labelRoom: 150, ringPad: 60, minZ: 0.5 };

const DESKTOP_MAX_Z: Readonly<Record<RestKind, number>> = { story: 0.95, cover: 1 };

const PEOPLE = {
  maxZ: 2.6,
  minSpan: 0.2,
  width: 0.7,
  height: 0.75,
  gap: 40,
  phoneInset: 76,
  inset: 120,
};

const TERRITORY_NUDGE = 0.08;

const DECISIONS_ZOOM = 0.86;

const EXPLORE_POSE: StoryPose = { x: 0, y: 0, z: 1, ox: 0, oy: 0 };

const TIMELAPSE = { fromZ: 2.6, delayMs: 250 };

const SHOT_MS: Readonly<Record<StorySegmentKind | "explore", number>> = {
  time_lapse: 5200,
  people: 1300,
  territory: 1200,
  decisions: 1200,
  explore: 900,
};

const COVER_TWEEN = { minMs: 700, maxMs: 1500, msPerSpan: 260, slideSpan: 0.4, slideFrom: 0.35 };

const REDUCED_TWEEN_MS = 1;

const restPose = ({ viewport, panel, kind }: RestPoseOptions) => {
  if (panel === null) return { x: 0, y: 0, z: NO_PANEL_Z, ox: 0, oy: 0 };

  const { width, height } = viewport;
  const ring = RING_RADIUS * mapFit(viewport);

  if (width < DESKTOP_MIN_WIDTH_PX) {
    const room = Math.max(PHONE.minHeight, panel.top - PHONE.panelGap - PHONE.top);
    const fits = Math.min((width / 2 - PHONE.side) / ring, (room / 2 - PHONE.ringPad) / ring);
    const z = Number.clamp(fits, { minimum: PHONE.minZ, maximum: PHONE.maxZ });

    return { x: 0, y: 0, z, ox: 0, oy: PHONE.top + room / 2 - height / 2 };
  }

  const left = panel.right + DESKTOP.panelGap;
  const room = width - left - DESKTOP.right;
  const fits = Math.min(
    (room / 2 - DESKTOP.labelRoom) / ring,
    (height / 2 - DESKTOP.ringPad) / ring,
  );
  const z = Number.clamp(fits, { minimum: DESKTOP.minZ, maximum: DESKTOP_MAX_Z[kind] });

  return { x: 0, y: 0, z, ox: left + room / 2 - width / 2, oy: 0 };
};

const peopleBounds = (scene: PassportScene) => {
  const listed = scene.chapters.people?.people.slice(0, STORY_PEOPLE_LISTED) ?? [];
  const nodes = Array.filterMap(listed, (person) =>
    Option.filter(Option.fromNullable(person.node), (node) => scene.band[node] !== BAND_SELF),
  );
  const xs = [0, ...nodes.map((node) => scene.world.x[node])];
  const ys = [0, ...nodes.map((node) => scene.world.y[node])];

  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

const peopleRegion = ({ width, height }: Viewport, panel: PanelBox | null) => {
  if (panel === null) return { width, height: height - PEOPLE.inset };
  if (width < DESKTOP_MIN_WIDTH_PX) return { width, height: panel.top - PEOPLE.phoneInset };

  return { width: width - (panel.right + PEOPLE.gap), height: height - PEOPLE.inset };
};

const territoryMean = (scene: PassportScene) => {
  const chosen = new Set(scene.chapters.territory?.ids);
  const mids = scene.world.territories.filter(({ id }) => chosen.has(id)).map(({ mid }) => mid);
  const count = Math.max(1, mids.length);

  return {
    x: Array.reduce(mids, 0, (sum, mid) => sum + Math.cos(mid)) / count,
    y: Array.reduce(mids, 0, (sum, mid) => sum + Math.sin(mid)) / count,
  };
};

export const createStoryShots = (scene: PassportScene) => {
  const bounds = peopleBounds(scene);
  const mean = territoryMean(scene);

  return ({ cue, viewport, panel }: ShotOptions) => {
    if (cue.mode === "explore") return EXPLORE_POSE;
    if (cue.mode === "cover") return restPose({ viewport, panel, kind: "cover" });

    const rest = restPose({ viewport, panel, kind: "story" });

    return Match.value(cue.segment).pipe(
      Match.discriminatorsExhaustive("kind")({
        time_lapse: () => rest,
        people: () => {
          const fit = mapFit(viewport);
          const region = peopleRegion(viewport, panel);
          const fits = Math.min(
            (region.width * PEOPLE.width) / ((bounds.x1 - bounds.x0 || PEOPLE.minSpan) * fit),
            (region.height * PEOPLE.height) / ((bounds.y1 - bounds.y0 || PEOPLE.minSpan) * fit),
          );
          const z = Number.clamp(fits, { minimum: rest.z, maximum: PEOPLE.maxZ });

          return { ...rest, x: (bounds.x0 + bounds.x1) / 2, y: (bounds.y0 + bounds.y1) / 2, z };
        },
        territory: () => ({ ...rest, x: mean.x * TERRITORY_NUDGE, y: mean.y * TERRITORY_NUDGE }),
        decisions: () => ({ ...rest, z: rest.z * DECISIONS_ZOOM }),
      }),
    );
  };
};

const shotTiming = (cue: StoryCue, zoomSpan: number) => {
  if (cue.mode === "explore") return { durMs: SHOT_MS.explore, slideFrom: 0 };
  if (cue.mode === "cover") {
    const durMs = Number.clamp(COVER_TWEEN.minMs + COVER_TWEEN.msPerSpan * zoomSpan, {
      minimum: COVER_TWEEN.minMs,
      maximum: COVER_TWEEN.maxMs,
    });

    return { durMs, slideFrom: zoomSpan > COVER_TWEEN.slideSpan ? COVER_TWEEN.slideFrom : 0 };
  }

  return { durMs: SHOT_MS[cue.segment.kind], slideFrom: 0 };
};

export const entryTween = ({ cue, pose, to, nowMs, reduced }: EntryTweenOptions) => {
  if (cue.mode === "story" && cue.segment.kind === "time_lapse") {
    return {
      from: (target: StoryPose) => ({ ...target, z: reduced ? target.z : TIMELAPSE.fromZ }),
      startMs: TIMELAPSE.delayMs,
      durMs: reduced ? REDUCED_TWEEN_MS : SHOT_MS.time_lapse,
      slideFrom: 0,
      clock: "chapter",
    } satisfies PoseTween;
  }

  if (pose === null) return null;

  const { durMs, slideFrom } = shotTiming(cue, Math.abs(Math.log(pose.z / to.z)));

  return {
    from: () => pose,
    startMs: nowMs,
    durMs: reduced ? REDUCED_TWEEN_MS : durMs,
    slideFrom,
    clock: "wall",
  } satisfies PoseTween;
};

export const tweenProgress = (tween: PoseTween, atMs: number) =>
  clampUnit((atMs - tween.startMs) / tween.durMs);

export const tweenPose = ({ tween, to, progress }: TweenPoseOptions) => {
  const from = tween.from(to);
  const ease = easeInOutCubic(progress);
  const slide = easeInOutCubic(clampUnit((progress - tween.slideFrom) / (1 - tween.slideFrom)));

  return {
    x: lerp({ from: from.x, to: to.x, t: ease }),
    y: lerp({ from: from.y, to: to.y, t: ease }),
    z: Math.exp(lerp({ from: Math.log(from.z), to: Math.log(to.z), t: ease })),
    ox: lerp({ from: from.ox, to: to.ox, t: slide }),
    oy: lerp({ from: from.oy, to: to.oy, t: slide }),
  };
};
