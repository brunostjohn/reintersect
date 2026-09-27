import { Array, Number } from "effect";

export const VIDEO_KEYFRAME_MAX = 6;
export const VIDEO_KEYFRAME_WIDTH = 640;

const KEYFRAME_INTERVAL_MS = 5000;

export interface KeyframeTimesOptions {
  readonly fromMs: number;
  readonly toMs: number;
  readonly max: number;
}

export const keyframeTimes = ({ fromMs, toMs, max }: KeyframeTimesOptions) => {
  if (toMs <= fromMs) return Array.empty<number>();

  const span = toMs - fromMs;
  const count = Number.clamp(Math.floor(span / KEYFRAME_INTERVAL_MS), { minimum: 1, maximum: max });

  return Array.makeBy(count, (index) => Math.floor(fromMs + ((index + 0.5) * span) / count));
};
