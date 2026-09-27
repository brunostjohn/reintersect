const CUBIC_BEZIER =
  /cubic-bezier\(\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*\)/;

const SOLVE_DEPTH = 24;

const bezier = (first: number, second: number, at: number) =>
  3 * first * at * (1 - at) ** 2 + 3 * second * at * at * (1 - at) + at ** 3;

export const easingProgress = (easing: string) => {
  const match = CUBIC_BEZIER.exec(easing);
  if (!match) return (time: number) => time;

  const [x1 = 0, y1 = 0, x2 = 1, y2 = 1] = match.slice(1).map(Number);
  const solve = (time: number, low: number, high: number, depth: number): number => {
    const middle = (low + high) / 2;
    if (depth === 0) return middle;

    return bezier(x1, x2, middle) < time
      ? solve(time, middle, high, depth - 1)
      : solve(time, low, middle, depth - 1);
  };

  return (time: number) => {
    if (time <= 0) return 0;
    if (time >= 1) return 1;

    return bezier(y1, y2, solve(time, 0, 1, SOLVE_DEPTH));
  };
};
