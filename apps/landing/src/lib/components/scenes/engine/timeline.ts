import type {
  CameraCue,
  CursorCue,
  DitherCue,
  SceneBeat,
  SceneTimeline,
} from "$lib/components/scenes/types";
import type {
  BuildSceneTimelineOptions,
  CubicBezierPoints,
  Easing,
  SceneClock,
  SceneCue,
  SceneDitherCue,
  ScenePointerCue,
  SceneSpan,
  SceneStep,
  SceneTrack,
} from "./types";

export const CAMERA_TRAVEL_MS = 600;
export const CURSOR_APPROACH_MS = 450;
export const CURSOR_PRESS_MS = 160;
export const CURSOR_FADE_IN_MS = 120;
export const CURSOR_FADE_OUT_DELAY_MS = 240;
export const CURSOR_FADE_MS = 180;
export const DITHER_SETTLE_MS = 900;
export const OVERVIEW_CAMERA: CameraCue = { key: "overview", target: null, zoom: 1, progress: 1 };
export const HIDDEN_CURSOR: CursorCue = { from: "", target: "", travel: 0, press: 0, opacity: 0 };
export const ORDERED_DITHER: DitherCue = { order: 1, find: null };

export const clamp01 = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;

export const cubicBezier = ({ x1, y1, x2, y2 }: CubicBezierPoints): Easing => {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const solveX = (x: number) =>
    Array.from({ length: 8 }).reduce<number>((t) => {
      const slope = slopeX(t);
      return Math.abs(slope) < 1e-6 ? t : clamp01(t - (sampleX(t) - x) / slope);
    }, x);

  return (value) => sampleY(solveX(clamp01(value)));
};

export const linear: Easing = (value) => clamp01(value);
export const cubicOut: Easing = (value) => 1 - (1 - clamp01(value)) ** 3;
export const cubicInOut: Easing = (value) => {
  const t = clamp01(value);

  return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
};
export const cameraEase = cubicBezier({ x1: 0.77, y1: 0, x2: 0.175, y2: 1 });
export const enterEase = cubicBezier({ x1: 0.23, y1: 1, x2: 0.32, y2: 1 });
export const streamEase = cubicBezier({ x1: 0.42, y1: 0, x2: 1, y2: 1 });

export const progressAt = (cue: SceneCue, elapsedMs: number) =>
  cue.step.durationMs > 0
    ? clamp01((elapsedMs - cue.at) / cue.step.durationMs)
    : Number(elapsedMs >= cue.at);

export const buildSceneCues = <TId extends string>(steps: readonly SceneStep<TId>[]) => {
  const cues: SceneCue<TId>[] = [];
  for (const step of steps) {
    const at = cues.at(-1)?.end ?? 0;
    const enteredAt = at + Math.max(0, step.durationMs);
    const readAt = enteredAt + (step.camera ? CAMERA_TRAVEL_MS : 0);
    const end = readAt + Math.max(0, step.readHoldMs ?? 0);
    cues.push({ id: step.id, step, at, enteredAt, readAt, end });
  }

  return cues;
};

const pointersOf = ({ step, at, end }: SceneCue): ScenePointerCue[] => {
  if (step.click) {
    return [{ at, target: step.click, fadeAt: at + CURSOR_FADE_OUT_DELAY_MS, hover: false }];
  }
  if (step.hover) return [{ at, target: step.hover, fadeAt: end, hover: true }];

  return [];
};

const ditherCues = (cues: readonly SceneCue[]) => {
  const list: SceneDitherCue[] = [];
  for (const { step, at } of cues) {
    if (!step.dither) continue;

    const from = list.at(-1)?.to ?? ORDERED_DITHER;
    list.push({ at, from, to: { ...from, ...step.dither } });
  }

  return list;
};

const beatCues = (cues: readonly SceneCue[]) => {
  const beats: SceneBeat[] = [];
  for (const { id, step, at, readAt } of cues) {
    if (!(step.beat ?? (step.readHoldMs ?? 0) > 0)) continue;

    const lead = step.click || step.hover ? CURSOR_APPROACH_MS : 0;
    const start = Math.max(beats.at(-1)?.at ?? 0, at - lead);
    beats.push({ id, at: start, settledAt: readAt });
  }

  return beats;
};

export const buildSceneTrack = <TId extends string>(
  steps: readonly SceneStep<TId>[],
): SceneTrack<TId> => {
  const cues = buildSceneCues(steps);

  return {
    cues,
    cameras: cues.filter((cue) => cue.step.camera),
    pointers: cues.flatMap(pointersOf),
    dithers: ditherCues(cues),
    beats: beatCues(cues),
    durationMs: cues.at(-1)?.end ?? 0,
  };
};

const cameraCue = (cue: SceneCue | undefined, elapsedMs: number): CameraCue => {
  const move = cue?.step.camera;
  if (!(cue && move)) return OVERVIEW_CAMERA;

  const { target, zoom = 1, compactOnly: _compactOnly, ...framing } = move;
  return {
    key: cue.id,
    target,
    zoom,
    progress: clamp01((elapsedMs - cue.enteredAt) / CAMERA_TRAVEL_MS),
    ...framing,
  };
};

export const cameraAt = (track: SceneTrack, elapsedMs: number): CameraCue => {
  const entered = track.cameras.filter((entry) => elapsedMs >= entry.enteredAt);
  const latest = entered.at(-1);
  const shared = cameraCue(
    entered.findLast((entry) => !entry.step.camera?.compactOnly),
    elapsedMs,
  );

  return latest?.step.camera?.compactOnly
    ? { ...shared, compact: cameraCue(latest, elapsedMs) }
    : shared;
};

export const cursorAt = (track: SceneTrack, elapsedMs: number): CursorCue => {
  const index = track.pointers.findLastIndex(
    (pointer) => elapsedMs >= pointer.at - CURSOR_APPROACH_MS,
  );
  const active = track.pointers[index];
  if (!active) return HIDDEN_CURSOR;

  const approachStart = active.at - CURSOR_APPROACH_MS;
  const pressing = !active.hover && elapsedMs >= active.at;
  const press = pressing
    ? Math.sin(clamp01((elapsedMs - active.at) / CURSOR_PRESS_MS) * Math.PI)
    : 0;
  const fadeIn = clamp01((elapsedMs - approachStart) / CURSOR_FADE_IN_MS);
  const fadeOut = 1 - cubicOut((elapsedMs - active.fadeAt) / CURSOR_FADE_MS);

  return {
    from: track.pointers[index - 1]?.target ?? active.target,
    target: active.target,
    travel: cubicInOut((elapsedMs - approachStart) / CURSOR_APPROACH_MS),
    press,
    opacity: fadeIn * fadeOut,
    ...(active.hover ? { trackTarget: true } : {}),
  };
};

const findAt = ({ from, to }: SceneDitherCue, settle: number) => {
  const previous = from.find;
  const next = to.find;
  if (next && previous && previous.target === next.target) {
    return {
      target: next.target,
      strength: previous.strength + (next.strength - previous.strength) * settle,
    };
  }
  if (next) return { target: next.target, strength: next.strength * settle };
  if (previous && settle < 1) {
    return { target: previous.target, strength: previous.strength * (1 - settle) };
  }

  return null;
};

export const ditherAt = (track: SceneTrack, elapsedMs: number): DitherCue => {
  const cue = track.dithers.findLast((entry) => elapsedMs >= entry.at);
  if (!cue) return ORDERED_DITHER;

  const settle = cubicOut((elapsedMs - cue.at) / DITHER_SETTLE_MS);
  return {
    order: cue.from.order + (cue.to.order - cue.from.order) * settle,
    find: findAt(cue, settle),
  };
};

const createClock = <TId extends string>(
  lookup: ReadonlyMap<TId, SceneCue<TId>>,
  elapsedMs: number,
): SceneClock<TId> => {
  const cue = (id: TId) => {
    const found = lookup.get(id);
    if (!found) throw new Error(`Unknown scene step: ${id}`);

    return found;
  };

  return {
    elapsedMs,
    cue,
    progress: (id, easing = linear) => easing(progressAt(cue(id), elapsedMs)),
    span: (id, { delayMs = 0, durationMs, easing = linear }: SceneSpan) =>
      easing(clamp01((elapsedMs - cue(id).at - delayMs) / Math.max(1, durationMs))),
    since: (id) => Math.max(0, elapsedMs - cue(id).at),
    reached: (id) => elapsedMs >= cue(id).at,
  };
};

const POSTER_LEAD_MS = 600;

export const buildSceneTimeline = <TState, const TId extends string>({
  id,
  steps,
  state,
  dither,
  posterBefore,
}: BuildSceneTimelineOptions<TState, TId>): SceneTimeline<TState> => {
  const track = buildSceneTrack(steps);
  const lookup = new Map(track.cues.map((cue) => [cue.id, cue] as const));
  const posterCue = posterBefore === undefined ? undefined : lookup.get(posterBefore);

  return {
    id,
    durationMs: track.durationMs,
    beats: track.beats,
    posterMs: posterCue ? Math.max(0, posterCue.at - POSTER_LEAD_MS) : undefined,
    frameAt: (elapsedMs) => {
      const time = Number.isFinite(elapsedMs)
        ? Math.max(0, Math.min(elapsedMs, track.durationMs))
        : 0;
      const clock = createClock(lookup, time);
      const stepped = ditherAt(track, time);

      return {
        state: state(clock),
        camera: cameraAt(track, time),
        cursor: cursorAt(track, time),
        dither: dither ? dither(clock, stepped) : stepped,
      };
    },
  };
};
