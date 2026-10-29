import { scaleTime } from "d3-scale";
import { Array, Option } from "effect";

export const ZOOM_LEVELS = ["twoWeeks", "month", "quarter", "year"] as const;

export type TimelineZoomLevel = (typeof ZOOM_LEVELS)[number];

export const DEFAULT_TIMELINE_ZOOM: TimelineZoomLevel = "month";

export const TIMELINE_DAY_MS = 86_400_000;

export const TODAY_RATIO = 0.8;

export const TIMELINE_RENDER_SPANS = 3;

export const ZOOM_SPAN_DAYS: Readonly<Record<TimelineZoomLevel, number>> = {
  twoWeeks: 14,
  month: 30,
  quarter: 91,
  year: 365,
};

export const MIN_ZOOM_SPAN_DAYS = 5;

export const MAX_ZOOM_SPAN_DAYS = 730;

export const ZOOM_PRESET_TOLERANCE = 0.01;

const WIDEST_ZOOM: TimelineZoomLevel = "year";

const FUTURE_RATIO = 0.5;

const PAST_LIMIT_DAYS = 365 * 5;

export interface TimelineDomain {
  readonly start: number;
  readonly end: number;
}

interface TimelineScaleOptions {
  readonly domain: TimelineDomain;
  readonly width: number;
}

export const createTimelineScale = ({ domain, width }: TimelineScaleOptions) =>
  scaleTime([domain.start, domain.end], [0, Math.max(0, width)]);

export type TimelineScale = ReturnType<typeof createTimelineScale>;

export const zoomSpan = (zoom: TimelineZoomLevel) => ZOOM_SPAN_DAYS[zoom] * TIMELINE_DAY_MS;

export const domainSpan = (domain: TimelineDomain) => domain.end - domain.start;

export const clampSpan = (span: number) =>
  Math.min(
    MAX_ZOOM_SPAN_DAYS * TIMELINE_DAY_MS,
    Math.max(MIN_ZOOM_SPAN_DAYS * TIMELINE_DAY_MS, span),
  );

const spanOver = (span: number, zoom: TimelineZoomLevel) => span / zoomSpan(zoom);

export const presetFor = (span: number) =>
  Array.findFirst(
    ZOOM_LEVELS,
    (zoom) => Math.abs(spanOver(span, zoom) - 1) <= ZOOM_PRESET_TOLERANCE,
  );

export const presetInward = (span: number) =>
  Array.findLast(ZOOM_LEVELS, (zoom) => spanOver(span, zoom) > 1 + ZOOM_PRESET_TOLERANCE);

export const presetOutward = (span: number) =>
  Array.findFirst(ZOOM_LEVELS, (zoom) => spanOver(span, zoom) < 1 - ZOOM_PRESET_TOLERANCE);

interface DomainAtOptions {
  readonly span: number;
  readonly at: number;
  readonly ratio: number;
}

export const domainAt = ({ span, at, ratio }: DomainAtOptions) => {
  const start = at - span * ratio;

  return { start, end: start + span };
};

export const domainRatio = (domain: TimelineDomain, at: number) =>
  (at - domain.start) / domainSpan(domain);

interface ZoomDomainOptions {
  readonly domain: TimelineDomain;
  readonly ratio: number;
  readonly anchor: number;
}

export const zoomDomain = ({ domain, ratio, anchor }: ZoomDomainOptions) => {
  const span = domainSpan(domain);

  return domainAt({
    span: clampSpan(span * ratio),
    at: domain.start + span * anchor,
    ratio: anchor,
  });
};

interface ClampDomainOptions {
  readonly domain: TimelineDomain;
  readonly now: number;
}

export const clampDomain = ({ domain, now }: ClampDomainOptions) => {
  const span = domainSpan(domain);
  const latestStart = now - span * (1 - FUTURE_RATIO);
  const earliestStart = now - PAST_LIMIT_DAYS * TIMELINE_DAY_MS;
  const start = Math.min(Math.max(domain.start, earliestStart), latestStart);

  return { start, end: start + span };
};

interface PanDomainOptions {
  readonly domain: TimelineDomain;
  readonly deltaPx: number;
  readonly width: number;
}

export const panDomain = ({ domain, deltaPx, width }: PanDomainOptions) => {
  if (width <= 0) return domain;

  const shift = (deltaPx / width) * domainSpan(domain);

  return { start: domain.start + shift, end: domain.end + shift };
};

export const renderWindow = (domain: TimelineDomain) => {
  const span = domainSpan(domain);

  return { start: domain.start - span, end: domain.end + span };
};

interface PanOffsetOptions {
  readonly rendered: TimelineDomain;
  readonly live: TimelineDomain;
  readonly width: number;
}

export const panOffsetPx = ({ rendered, live, width }: PanOffsetOptions) => {
  const span = domainSpan(live);

  return span <= 0 ? 0 : ((rendered.start - live.start) / span) * width;
};

export const momentsWindow = (domain: TimelineDomain) => {
  const outward = Option.getOrElse(presetOutward(domainSpan(domain)), () => WIDEST_ZOOM);
  const span = zoomSpan(outward);

  return {
    from: (Math.floor(domain.start / span) - 1) * span,
    to: (Math.ceil(domain.end / span) + 1) * span,
  };
};
