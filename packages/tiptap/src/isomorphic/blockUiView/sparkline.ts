import { Array } from "effect";

export const SPARKLINE_WIDTH = 72;
export const SPARKLINE_HEIGHT = 24;

const INSET = 3;

export const sparklinePoints = (values: ReadonlyArray<number>) => {
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const step = values.length > 1 ? (SPARKLINE_WIDTH - INSET * 2) / (values.length - 1) : 0;
  const usable = SPARKLINE_HEIGHT - INSET * 2;

  return Array.map(values, (value, index) => ({
    x: INSET + index * step,
    y: span === 0 ? SPARKLINE_HEIGHT / 2 : INSET + usable - ((value - min) / span) * usable,
  }));
};

export const sparklinePath = (points: ReadonlyArray<{ readonly x: number; readonly y: number }>) =>
  Array.join(
    Array.map(points, ({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`),
    " ",
  );
