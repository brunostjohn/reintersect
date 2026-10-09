import type { CubicBezier } from "./types";

const NEWTON_PASSES = [0, 1, 2, 3, 4, 5];
const NEWTON_EPSILON = 1e-4;
const NEWTON_SLOPE_EPSILON = 1e-6;

export const makeEaseSampler = ([x1, y1, x2, y2]: CubicBezier) => {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const curveX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const curveY = (t: number) => ((ay * t + by) * t + cy) * t;
  const solveX = (x: number) =>
    NEWTON_PASSES.reduce((t) => {
      const error = curveX(t) - x;
      const slope = slopeX(t);
      if (Math.abs(error) < NEWTON_EPSILON || Math.abs(slope) < NEWTON_SLOPE_EPSILON) return t;

      return t - error / slope;
    }, x);

  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;

    return curveY(solveX(x));
  };
};
