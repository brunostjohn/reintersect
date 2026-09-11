import type { WordmarkPoint } from "./types";

interface Circle {
  cx: number;
  cy: number;
  r: number;
}

interface Cubic {
  from: WordmarkPoint;
  c1: WordmarkPoint;
  c2: WordmarkPoint;
  to: WordmarkPoint;
}

interface Segment {
  command: string;
  values: number[];
  from: WordmarkPoint;
  to: WordmarkPoint;
}

interface CutArmWithRingOptions {
  path: string;
  ring: string;
}

const numbersIn = (source: string) =>
  [...source.matchAll(/-?\d*\.?\d+(?:e-?\d+)?/g)].map((match) => Number(match[0]));

const format = (value: number) => String(Number(value.toFixed(4)));

const circleFrom = (ring: string): Circle => {
  const values = numbersIn(ring);
  const xs = values.filter((_, index) => index % 2 === 0);
  const ys = values.filter((_, index) => index % 2 === 1);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);

  return {
    cx: (minX + maxX) / 2,
    cy: (Math.min(...ys) + Math.max(...ys)) / 2,
    r: (maxX - minX) / 2,
  };
};

const parseSegments = (path: string) =>
  [...path.matchAll(/([MHVCZ])([^MHVCZ]*)/g)].reduce<Segment[]>((segments, match) => {
    const command = match[1] ?? "";
    const values = numbersIn(match[2] ?? "");
    const from = segments.at(-1)?.to ?? { x: 0, y: 0 };
    const to = {
      x: command === "V" || command === "Z" ? from.x : (values.at(-2) ?? from.x),
      y: command === "H" || command === "Z" ? from.y : (values.at(-1) ?? from.y),
    };
    const reset = command === "Z" ? (segments[0]?.to ?? from) : to;
    segments.push({ command, values, from, to: reset });

    return segments;
  }, []);

const pointAt = ({ from, c1, c2, to }: Cubic, t: number): WordmarkPoint => {
  const u = 1 - t;
  const weights = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  const points = [from, c1, c2, to];

  return {
    x: points.reduce((sum, point, index) => sum + point.x * (weights[index] ?? 0), 0),
    y: points.reduce((sum, point, index) => sum + point.y * (weights[index] ?? 0), 0),
  };
};

const mix = (a: WordmarkPoint, b: WordmarkPoint, t: number): WordmarkPoint => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

const tailFrom = (cubic: Cubic, t: number): Cubic => {
  const ab = mix(cubic.from, cubic.c1, t);
  const bc = mix(cubic.c1, cubic.c2, t);
  const cd = mix(cubic.c2, cubic.to, t);
  const bcd = mix(bc, cd, t);

  return { from: mix(mix(ab, bc, t), bcd, t), c1: bcd, c2: cd, to: cubic.to };
};

const exitParameter = (cubic: Cubic, circle: Circle) => {
  const outside = (t: number) =>
    Math.hypot(pointAt(cubic, t).x - circle.cx, pointAt(cubic, t).y - circle.cy) > circle.r;

  return Array.from({ length: 48 }).reduce<[number, number]>(
    ([inner, outer]) => {
      const middle = (inner + outer) / 2;
      return outside(middle) ? [inner, middle] : [middle, outer];
    },
    [0, 1],
  )[1];
};

const cubicOf = (segment: Segment): Cubic => ({
  from: segment.from,
  c1: { x: segment.values[0] ?? 0, y: segment.values[1] ?? 0 },
  c2: { x: segment.values[2] ?? 0, y: segment.values[3] ?? 0 },
  to: segment.to,
});

const serialize = ({ command, values }: Segment) => `${command}${values.map(format).join(" ")}`;

export const cutArmWithRing = ({ path, ring }: CutArmWithRingOptions) => {
  const circle = circleFrom(ring);
  const segments = parseSegments(path);
  const cubics = segments.filter((segment) => segment.command === "C");
  const [underside] = cubics;
  const top = cubics.at(-1);
  if (!(underside && top)) return path;

  const remainder = tailFrom(cubicOf(underside), exitParameter(cubicOf(underside), circle));
  const between = segments.slice(segments.indexOf(underside) + 1, segments.indexOf(top));
  const start = `M${format(remainder.from.x)} ${format(remainder.from.y)}`;
  const curve = `C${[remainder.c1, remainder.c2, remainder.to].map((p) => `${format(p.x)} ${format(p.y)}`).join(" ")}`;
  const arc = `A${format(circle.r)} ${format(circle.r)} 0 0 0 ${format(remainder.from.x)} ${format(remainder.from.y)}`;

  return `${start}${curve}${between.map(serialize).join("")}${arc}Z`;
};
