import type { StoryMomentKind, StoryPhase } from "@reintersect/effect/schema";
import type { TimelineScale } from "./timelineScale";
import { Array, Option, Order } from "effect";

export const TIMELINE_ROW_HEIGHT = 64;

export const TIMELINE_AXIS_HEIGHT = 48;

export const TIMELINE_GUTTER_CLASS =
  "[--timeline-gutter:1rem] sm:[--timeline-gutter:1.5rem] lg:[--timeline-gutter:2rem]";

export const TIMELINE_GUTTER_PADDING_CLASS = "px-[var(--timeline-gutter)]";

export const TIMELINE_TITLE_MAX_WIDTH = "min(24rem, calc(100% - 2 * var(--timeline-gutter, 0px)))";

export const TIMELINE_TITLE_TOP = 8;

export const TIMELINE_TITLE_HEIGHT = 20;

export const TIMELINE_BAR_TOP = 32;

export const TIMELINE_BAR_HEIGHT = 14;

export const TIMELINE_LABEL_TOP = 50;

export const TIMELINE_MOMENT_GAP_PX = 24;

export const TIMELINE_LABEL_MIN_PX = 28;

export const TIMELINE_MOMENT_HIT_PX = 16;

export const TIMELINE_MOMENT_LABEL_LEAD_PX = 4;

export const TIMELINE_CARD_WIDTH = 296;

export const TIMELINE_PAN_LAYER_CLASS =
  "absolute inset-y-0 will-change-transform [transform:translate3d(var(--timeline-pan,0px),0,0)]";

const MIN_BAR_PX = TIMELINE_BAR_HEIGHT;

const BAR_OVERHANG_PX = 32;

const LABEL_GAP_PX = 8;

const LABEL_MAX_PX = 132;

const CARD_ROOM_PX = 168;

const CARD_GAP_PX = 6;

const CARD_EDGE_PX = 8;

const CARD_POINTER_LEAD_PX = 24;

const OPENING_PHASE: StoryPhase = "discussing";

const MOMENT_PRIORITY: Readonly<Record<StoryMomentKind, number>> = {
  decision: 2,
  agreed: 1,
  call: 0,
};

interface StoryBarEndOptions {
  readonly phase: StoryPhase;
  readonly lastActivityAt: number;
  readonly phaseChangedAt: number;
  readonly now: number;
}

export const storyBarEnd = ({ phase, lastActivityAt, phaseChangedAt, now }: StoryBarEndOptions) =>
  phase === "done" ? Math.min(now, Math.max(lastActivityAt, phaseChangedAt)) : now;

export interface PhaseChangePoint {
  readonly id: string;
  readonly phase: StoryPhase;
  readonly fromPhase?: StoryPhase | null;
  readonly at: number;
}

export interface PhaseSegment {
  readonly phase: StoryPhase;
  readonly start: number;
  readonly end: number;
  readonly current: boolean;
}

type PhaseSpan = Omit<PhaseSegment, "current">;

interface PhaseSegmentsOptions {
  readonly startedAt: number;
  readonly endAt: number;
  readonly phase: StoryPhase;
  readonly changes: ReadonlyArray<PhaseChangePoint>;
}

const byChangeOrder = Order.combine(
  Order.mapInput(Order.number, (change: PhaseChangePoint) => change.at),
  Order.mapInput(Order.string, (change: PhaseChangePoint) => change.id),
);

const mergeSpan = (spans: ReadonlyArray<PhaseSpan>, span: PhaseSpan) =>
  Option.match(Array.last(spans), {
    onNone: () => [span],
    onSome: (previous) =>
      previous.phase === span.phase
        ? Array.append(Array.dropRight(spans, 1), { ...previous, end: span.end })
        : Array.append(spans, span),
  });

export const phaseSegments = ({ startedAt, endAt, phase, changes }: PhaseSegmentsOptions) => {
  const end = Math.max(endAt, startedAt);
  const ordered = Array.sort(changes, byChangeOrder);
  const opening = Option.match(Array.head(ordered), {
    onNone: () => phase,
    onSome: (first) => first.fromPhase ?? OPENING_PHASE,
  });
  const marks = Array.prepend(
    Array.map(ordered, (change) => ({
      phase: change.phase,
      at: Math.min(Math.max(change.at, startedAt), end),
    })),
    { phase: opening, at: startedAt },
  );
  const ends = Array.append(
    Array.map(Array.drop(marks, 1), (mark) => mark.at),
    end,
  );
  const spans = Array.zipWith(marks, ends, (mark, until) => ({
    phase: mark.phase,
    start: mark.at,
    end: until,
  }));
  const current = Array.map(spans, (span, index) =>
    index === spans.length - 1 ? { ...span, phase } : span,
  );
  const merged = Array.reduce(
    Array.filter(current, (span) => span.end > span.start),
    Array.empty<PhaseSpan>(),
    mergeSpan,
  );
  const settled = merged.length > 0 ? merged : [{ phase, start: startedAt, end }];

  return Array.map(settled, (span, index) => ({
    ...span,
    current: index === settled.length - 1 && span.phase === phase,
  }));
};

export interface TimelineBar {
  readonly x: number;
  readonly width: number;
}

interface SpanGeometryOptions {
  readonly start: number;
  readonly end: number;
  readonly scale: TimelineScale;
}

export const spanGeometry = ({ start, end, scale }: SpanGeometryOptions) => {
  const [, renderWidth] = scale.range();
  const right = Math.min(scale(end), renderWidth + BAR_OVERHANG_PX);
  const left = Math.max(Math.min(scale(start), right - MIN_BAR_PX), -BAR_OVERHANG_PX);

  return { x: left, width: Math.max(0, right - left) };
};

interface BarGeometryOptions {
  readonly segments: ReadonlyArray<PhaseSegment>;
  readonly scale: TimelineScale;
}

export const barGeometry = ({ segments, scale }: BarGeometryOptions) =>
  spanGeometry({
    start: Option.getOrUndefined(Array.head(segments))?.start ?? 0,
    end: Option.getOrUndefined(Array.last(segments))?.end ?? 0,
    scale,
  });

interface StickyTitleOptions {
  readonly bar: TimelineBar;
  readonly laneWidth: number;
}

export const stickyTitleTransform = ({ bar, laneWidth }: StickyTitleOptions) =>
  `translate3d(clamp(var(--timeline-gutter, 0px), calc(${bar.x - laneWidth}px + var(--timeline-pan, 0px)), calc(${laneWidth}px - var(--timeline-gutter, 0px) - 100%)), 0, 0)`;

export interface CardAnchor {
  readonly x: number;
  readonly top: number;
  readonly bottom: number;
}

interface PlaceCardOptions {
  readonly anchor: CardAnchor;
  readonly width: number;
  readonly height: number;
}

export const placeCard = ({ anchor, width, height }: PlaceCardOptions) => {
  const left = Math.max(
    CARD_EDGE_PX,
    Math.min(anchor.x - CARD_POINTER_LEAD_PX, width - TIMELINE_CARD_WIDTH - CARD_EDGE_PX),
  );
  const below = height - anchor.bottom >= CARD_ROOM_PX || anchor.top < CARD_ROOM_PX;

  return below
    ? { left, top: anchor.bottom + CARD_GAP_PX, above: false }
    : { left, top: anchor.top - CARD_GAP_PX, above: true };
};

export interface MomentPoint {
  readonly id: string;
  readonly kind: StoryMomentKind;
  readonly at: number;
}

export interface MomentCluster<TMoment extends MomentPoint = MomentPoint> {
  readonly key: string;
  readonly kind: StoryMomentKind;
  readonly x: number;
  readonly at: number;
  readonly count: number;
  readonly lead: TMoment;
}

interface ClusterMomentsOptions<TMoment extends MomentPoint> {
  readonly moments: ReadonlyArray<TMoment>;
  readonly scale: TimelineScale;
  readonly minGapPx: number;
}

interface Placement {
  readonly id: string;
  readonly x: number;
}

type PlacedMoment<TMoment extends MomentPoint> = TMoment & Placement;

const byPlacement = Order.combine(
  Order.mapInput(Order.number, (moment: Placement) => moment.x),
  Order.mapInput(Order.string, (moment: Placement) => moment.id),
);

const leadOf = <TMoment extends MomentPoint>(
  best: PlacedMoment<TMoment>,
  moment: PlacedMoment<TMoment>,
) => (MOMENT_PRIORITY[moment.kind] > MOMENT_PRIORITY[best.kind] ? moment : best);

export const clusterMoments = <TMoment extends MomentPoint>({
  moments,
  scale,
  minGapPx,
}: ClusterMomentsOptions<TMoment>) => {
  const [, width] = scale.range();
  const placed = Array.sort(
    Array.filterMap(moments, (moment) => {
      const x = scale(moment.at);

      return x >= 0 && x <= width
        ? Option.some<PlacedMoment<TMoment>>({ ...moment, x })
        : Option.none();
    }),
    byPlacement,
  );

  return Array.chop(placed, (points) => {
    const first = Array.headNonEmpty(points);
    const [members, rest] = Array.span(
      points,
      (point, index) => index === 0 || point.x - first.x < minGapPx,
    );
    const lead = Array.reduce(members, first, leadOf);
    const cluster: MomentCluster<TMoment> = {
      key: lead.id,
      kind: lead.kind,
      x: lead.x,
      at: lead.at,
      count: members.length,
      lead,
    };

    return [cluster, rest] as const;
  });
};

export interface TimelineEdgeCuts {
  readonly left: boolean;
  readonly right: boolean;
}

interface EdgeCutsOptions {
  readonly bar: TimelineBar;
  readonly momentsX: ReadonlyArray<number>;
  readonly laneWidth: number;
}

const crossesEdge = (bar: TimelineBar, edge: number) =>
  bar.width > 0 && bar.x < edge && bar.x + bar.width > edge;

const momentReachesEdge = (x: number, edge: number) =>
  x > edge - LABEL_MAX_PX + TIMELINE_MOMENT_LABEL_LEAD_PX && x < edge + TIMELINE_MOMENT_HIT_PX / 2;

const cutAt = ({ bar, momentsX }: EdgeCutsOptions, edge: number) =>
  crossesEdge(bar, edge) || Array.some(momentsX, (x) => momentReachesEdge(x, edge));

export const edgeCuts = (options: EdgeCutsOptions) => ({
  left: cutAt(options, options.laneWidth),
  right: cutAt(options, options.laneWidth * 2),
});

export const momentLabelRooms = (clusters: ReadonlyArray<Pick<MomentCluster, "x">>) =>
  Array.map(clusters, (cluster, index) =>
    Option.match(Array.get(clusters, index + 1), {
      onNone: () => LABEL_MAX_PX,
      onSome: (next) => Math.min(LABEL_MAX_PX, next.x - cluster.x - LABEL_GAP_PX),
    }),
  );
