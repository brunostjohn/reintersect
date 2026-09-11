export const ENTRANCE_RISE_PX = 6;
export const ENTRANCE_RISE_BLOCK_PX = 12;
export const AGENT_STATUS_REVEAL_MS = 360;
export const AGENT_STATUS_WORD_STAGGER_MS = 24;
export const AGENT_STATUS_WORD_CAP = 6;
export const AGENT_STATUS_WORD_FADE_MS =
  AGENT_STATUS_REVEAL_MS - AGENT_STATUS_WORD_STAGGER_MS * AGENT_STATUS_WORD_CAP;
export const AGENT_STATUS_OUTGOING_STAGGER_MS = 16;
export const AGENT_STATUS_OUTGOING_FADE_MS = 200;
export const DECISION_RUN_REVEAL_MS = 240;
export const PROCESSING_STEP_STAGGER_MS = 60;
export const DECISION_ACTIONS_REVEAL_MS = 300;
export const DECISION_ACTION_STAGGER_MS = 40;

const clamp = (value: number) => Math.max(0, Math.min(1, value));

export const entranceRise = (progress: number, distance = ENTRANCE_RISE_PX) =>
  progress >= 1 ? undefined : `translateY(${(1 - progress) * distance}px)`;

interface StaggeredEntranceOptions {
  progress: number;
  durationMs: number;
  index: number;
  stepMs: number;
}

export const staggeredEntrance = ({
  progress,
  durationMs,
  index,
  stepMs,
}: StaggeredEntranceOptions) => {
  const start = index * stepMs;
  const span = Math.max(1, durationMs - start);
  const eased = clamp((clamp(progress) * durationMs - start) / span);

  return 1 - (1 - eased) ** 3;
};

interface CubicBezierOptions {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export const cubicBezier = (value: number, { x1, y1, x2, y2 }: CubicBezierOptions) => {
  const sample = (t: number, a: number, b: number) =>
    3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
  const derivative = (t: number, a: number, b: number) =>
    3 * (1 - t) ** 2 * a + 6 * (1 - t) * t * (b - a) + 3 * t ** 2 * (1 - b);
  const target = clamp(value);
  const solved = Array.from({ length: 5 }, () => 0).reduce((t: number) => {
    const slope = derivative(t, x1, x2);
    return slope === 0 ? t : t - (sample(t, x1, x2) - target) / slope;
  }, target);

  return sample(clamp(solved), y1, y2);
};
