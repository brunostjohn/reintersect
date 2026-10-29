import type { StoryPhase } from "@reintersect/effect/schema";
import type { PhaseSegment, TimelineBar, TimelineEdgeCuts } from "./timelineLayout";
import type { TimelineScale } from "./timelineScale";
import { Array, Order } from "effect";

const TRACK_BASE_ALPHA = 0.2;

const TRACK_CURRENT_ALPHA = 0.36;

const TRACK_BLEND_PX = 8;

const WARM_PEAK_ALPHA = 0.5;

const WARM_RAMP_PX = 160;

const WARM_FALLOFF_PX = 10;

export const TIMELINE_EDGE_FADE_PX = 40;

const WARM_CURVE = [
  { at: 0, weight: 0 },
  { at: 0.5, weight: 0.25 },
  { at: 0.8, weight: 0.64 },
  { at: 1, weight: 1 },
] as const;

const LIVE_PHASES: ReadonlySet<StoryPhase> = new Set(["discussing", "waiting", "doing"]);

export interface PaintStop {
  readonly offset: number;
  readonly alpha: number;
}

interface PxStop {
  readonly px: number;
  readonly alpha: number;
}

const normalized = (stops: ReadonlyArray<PxStop>, bar: TimelineBar) => {
  if (bar.width <= 0) return [];

  const [, settled] = Array.mapAccum(stops, 0, (floor, { px, alpha }) => {
    const offset = Math.max(floor, Math.min(1, Math.max(0, (px - bar.x) / bar.width)));

    return [offset, { offset, alpha }] as const;
  });

  return settled;
};

const segmentAlpha = ({ phase, current }: PhaseSegment) =>
  current && LIVE_PHASES.has(phase) ? TRACK_CURRENT_ALPHA : TRACK_BASE_ALPHA;

const fadesOut = ({ phase, current }: PhaseSegment) => current && phase === "quiet";

interface TrackStopsOptions {
  readonly segments: ReadonlyArray<PhaseSegment>;
  readonly bar: TimelineBar;
  readonly scale: TimelineScale;
}

export const trackStops = ({ segments, bar, scale }: TrackStopsOptions) => {
  const half = TRACK_BLEND_PX / 2;
  const last = segments.length - 1;
  const stops = Array.flatMap(segments, (segment, index) => {
    const alpha = segmentAlpha(segment);
    const from = index === 0 ? bar.x : scale(segment.start) + half;
    const to = index === last ? bar.x + bar.width : scale(segment.end) - half;

    return [
      { px: from, alpha },
      { px: to, alpha: fadesOut(segment) ? 0 : alpha },
    ];
  });

  return normalized(stops, bar);
};

interface WarmthStopsOptions {
  readonly decisionsX: ReadonlyArray<number>;
  readonly bar: TimelineBar;
}

export const warmthStops = ({ decisionsX, bar }: WarmthStopsOptions) => {
  const end = bar.x + bar.width;
  const inside = Array.sort(
    Array.filter(decisionsX, (x) => x >= bar.x && x <= end),
    Order.number,
  );
  const [, ramps] = Array.mapAccum(inside, bar.x, (anchor, x) => {
    const from = Math.min(x, Math.max(anchor, x - WARM_RAMP_PX));
    const curve = Array.map(WARM_CURVE, ({ at, weight }) => ({
      px: from + (x - from) * at,
      alpha: WARM_PEAK_ALPHA * weight,
    }));

    return [
      x + WARM_FALLOFF_PX,
      Array.append(curve, { px: x + WARM_FALLOFF_PX, alpha: 0 }),
    ] as const;
  });

  return normalized(Array.flatten(ramps), bar);
};

const percent = (value: number) => `${Math.round(value * 10_000) / 100}%`;

const gradient = (stops: ReadonlyArray<PaintStop>, color: (alpha: number) => string) =>
  stops.length < 2
    ? undefined
    : `linear-gradient(to right, ${Array.map(stops, ({ offset, alpha }) => `${color(alpha)} ${percent(offset)}`).join(", ")})`;

export const trackBackground = (stops: ReadonlyArray<PaintStop>) =>
  gradient(stops, (alpha) => `hsl(var(--muted-foreground) / ${alpha})`);

export const warmthBackground = (stops: ReadonlyArray<PaintStop>) =>
  gradient(stops, (alpha) => `color-mix(in srgb, currentColor ${percent(alpha)}, transparent)`);

export const edgeFadeMask = ({ left, right }: TimelineEdgeCuts) => {
  if (!(left || right)) return undefined;

  // i18n-ignore: CSS mask gradient stops
  const from = left ? `transparent, black ${TIMELINE_EDGE_FADE_PX}px` : "black";
  const to = right ? `black calc(100% - ${TIMELINE_EDGE_FADE_PX}px), transparent` : "black";

  return `linear-gradient(to right, ${from}, ${to})`;
};
