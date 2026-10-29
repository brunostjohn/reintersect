import { Array, Duration, Option, Order } from "effect";

export const STORY_ACTIVITY_WEEKS = 8;

export const STORY_ACTIVITY_DAYS = STORY_ACTIVITY_WEEKS * 7;

const DAY_MS = Duration.toMillis(Duration.days(1));

const TICK_EVERY_DAYS = 14;

export interface StoryActivityDayRow {
  readonly day: number;
  readonly count: number;
}

interface StoryActivityBarsOptions {
  readonly rows: ReadonlyArray<StoryActivityDayRow>;
  readonly from: number;
}

const utcDayStart = (at: number) => Math.floor(at / DAY_MS) * DAY_MS;

export const storyActivityFrom = (now: number) =>
  utcDayStart(now) - (STORY_ACTIVITY_DAYS - 1) * DAY_MS;

export const storyActivityBars = ({ rows, from }: StoryActivityBarsOptions) =>
  Array.makeBy(STORY_ACTIVITY_DAYS, (index): StoryActivityDayRow => {
    const day = from + index * DAY_MS;

    return {
      day,
      count: Array.reduce(
        Array.filter(rows, (row) => utcDayStart(row.day) === day),
        0,
        (total, row) => total + row.count,
      ),
    };
  });

export const storyActivityTotal = (bars: ReadonlyArray<StoryActivityDayRow>) =>
  Array.reduce(bars, 0, (total, bar) => total + bar.count);

export const storyActivityPeak = (bars: ReadonlyArray<StoryActivityDayRow>) =>
  Array.match(bars, {
    onEmpty: () => 0,
    onNonEmpty: (nonEmpty) =>
      Array.max(
        Array.map(nonEmpty, ({ count }) => count),
        Order.number,
      ),
  });

export const storyActivityTickDays = (bars: ReadonlyArray<StoryActivityDayRow>) =>
  Array.filterMap(bars, ({ day }, index) =>
    Option.liftPredicate(day, () => index % TICK_EVERY_DAYS === 0 || index === bars.length - 1),
  );

interface StoryActivityTickAnchorOptions {
  readonly index: number;
  readonly count: number;
}

export const storyActivityTickAnchor = ({ index, count }: StoryActivityTickAnchorOptions) => {
  if (index === 0) return "start" as const;
  if (index === count - 1) return "end" as const;

  return "middle" as const;
};
