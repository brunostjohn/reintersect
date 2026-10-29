import type { TimelineDomain, TimelineScale } from "./timelineScale";
import { Array, Option, Order, pipe } from "effect";
import { TIMELINE_DAY_MS } from "./timelineScale";

export interface TimelineTick {
  readonly at: number;
  readonly x: number;
  readonly label?: string;
}

export interface TimelinePeriod {
  readonly at: number;
  readonly x: number;
  readonly span: number;
  readonly label: string;
}

export interface TimelineAxisTicks {
  readonly periods: ReadonlyArray<TimelinePeriod>;
  readonly ticks: ReadonlyArray<TimelineTick>;
}

export interface TimelineGridLine {
  readonly at: number;
  readonly x: number;
  readonly major: boolean;
}

const DAY_NUMBER = new Intl.DateTimeFormat(undefined, { day: "numeric" });

const MONTH_LABEL = new Intl.DateTimeFormat(undefined, { month: "short" });

const MONTH_PERIOD = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });

const YEAR_PERIOD = new Intl.DateTimeFormat(undefined, { year: "numeric" });

type TickUnit = "day" | "week" | "month" | "year";

type PeriodUnit = Extract<TickUnit, "month" | "year">;

interface TickUnitRule {
  readonly days: number;
  readonly floor: (date: Date) => Date;
  readonly step: (origin: Date, index: number) => Date;
  readonly ordinal: (date: Date) => number;
  readonly label: (date: Date) => string;
}

const dayOrdinal = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / TIMELINE_DAY_MS;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const TICK_UNITS: Readonly<Record<TickUnit, TickUnitRule>> = {
  day: {
    days: 1,
    floor: startOfDay,
    step: addDays,
    ordinal: dayOrdinal,
    label: (date) => DAY_NUMBER.format(date),
  },
  week: {
    days: 7,
    floor: (date) => addDays(date, -((date.getDay() + 6) % 7)),
    step: (origin, index) => addDays(origin, index * 7),
    ordinal: (date) => Math.floor((dayOrdinal(date) + 3) / 7),
    label: (date) => DAY_NUMBER.format(date),
  },
  month: {
    days: 28,
    floor: (date) => new Date(date.getFullYear(), date.getMonth(), 1),
    step: (origin, index) => new Date(origin.getFullYear(), origin.getMonth() + index, 1),
    ordinal: (date) => date.getFullYear() * 12 + date.getMonth(),
    label: (date) => MONTH_LABEL.format(date),
  },
  year: {
    days: 365,
    floor: (date) => new Date(date.getFullYear(), 0, 1),
    step: (origin, index) => new Date(origin.getFullYear() + index, 0, 1),
    ordinal: (date) => date.getFullYear(),
    label: (date) => YEAR_PERIOD.format(date),
  },
};

const PERIOD_LABELS: Readonly<Record<PeriodUnit, (date: Date) => string>> = {
  month: (date) => MONTH_PERIOD.format(date),
  year: (date) => YEAR_PERIOD.format(date),
};

interface TickPlan {
  readonly minPxPerDay: number;
  readonly period: PeriodUnit;
  readonly labeled: TickUnit;
  readonly minor?: TickUnit;
  readonly minLabelGapPx: number;
}

const MONTH_TICKS: TickPlan = {
  minPxPerDay: 0,
  period: "year",
  labeled: "month",
  minLabelGapPx: 36,
};

const TICK_PLANS: ReadonlyArray<TickPlan> = [
  { minPxPerDay: 52, period: "month", labeled: "day", minLabelGapPx: 24 },
  { minPxPerDay: 20, period: "month", labeled: "week", minor: "day", minLabelGapPx: 24 },
  { minPxPerDay: 6, period: "month", labeled: "week", minLabelGapPx: 24 },
  MONTH_TICKS,
];

const tickPlanFor = (pxPerDay: number) =>
  pipe(
    Array.findFirst(TICK_PLANS, (plan) => pxPerDay >= plan.minPxPerDay),
    Option.getOrElse(() => MONTH_TICKS),
  );

const scaleDomain = (scale: TimelineScale) => {
  const [start, end] = scale.domain();

  return { start: start.getTime(), end: end.getTime() };
};

const unitCount = (rule: TickUnitRule, domain: TimelineDomain) =>
  Math.ceil((domain.end - domain.start) / (rule.days * TIMELINE_DAY_MS)) + 2;

const unitDates = (rule: TickUnitRule, domain: TimelineDomain) => {
  const origin = rule.floor(new Date(domain.start));

  return Array.filter(
    Array.makeBy(unitCount(rule, domain), (index) => rule.step(origin, index)),
    (date) => date.getTime() >= domain.start && date.getTime() <= domain.end,
  );
};

const byAt = Order.mapInput(Order.number, (tick: { readonly at: number }) => tick.at);

const periodsFor = (scale: TimelineScale, unit: PeriodUnit) => {
  const rule = TICK_UNITS[unit];
  const domain = scaleDomain(scale);
  const origin = rule.floor(new Date(domain.start));
  const starts = Array.makeBy(unitCount(rule, domain), (index) => rule.step(origin, index));

  return Array.filterMap(starts, (date, index) => {
    const x = scale(date);

    return date.getTime() < domain.end
      ? Option.some({
          at: date.getTime(),
          x,
          span: scale(rule.step(origin, index + 1)) - x,
          label: PERIOD_LABELS[unit](date),
        })
      : Option.none();
  });
};

export const ticksFor = (scale: TimelineScale) => {
  const [, width] = scale.range();
  const domain = scaleDomain(scale);
  const pxPerDay = (TIMELINE_DAY_MS / Math.max(domain.end - domain.start, 1)) * width;
  const plan = tickPlanFor(pxPerDay);
  const rule = TICK_UNITS[plan.labeled];
  const every = Math.max(1, Math.ceil(plan.minLabelGapPx / Math.max(rule.days * pxPerDay, 1)));
  const labeled = Array.map(unitDates(rule, domain), (date) => ({
    at: date.getTime(),
    x: scale(date),
    label: rule.ordinal(date) % every === 0 ? rule.label(date) : undefined,
  }));
  const labeledAt = new Set(Array.map(labeled, (tick) => tick.at));
  const minor =
    plan.minor === undefined
      ? []
      : Array.filterMap(unitDates(TICK_UNITS[plan.minor], domain), (date) =>
          labeledAt.has(date.getTime())
            ? Option.none()
            : Option.some({ at: date.getTime(), x: scale(date) }),
        );

  const ticks: ReadonlyArray<TimelineTick> = Array.appendAll(labeled, minor);

  return { periods: periodsFor(scale, plan.period), ticks: Array.sort(ticks, byAt) };
};

export const gridLinesFor = ({ periods, ticks }: TimelineAxisTicks) => {
  const majors = Array.filterMap(periods, ({ at, x }) =>
    x >= 0 ? Option.some({ at, x, major: true }) : Option.none(),
  );
  const majorAt = new Set(Array.map(majors, (line) => line.at));
  const minors = Array.filterMap(ticks, ({ at, x, label }) =>
    label !== undefined && !majorAt.has(at) ? Option.some({ at, x, major: false }) : Option.none(),
  );

  const lines: ReadonlyArray<TimelineGridLine> = Array.appendAll(majors, minors);

  return Array.sort(lines, byAt);
};
