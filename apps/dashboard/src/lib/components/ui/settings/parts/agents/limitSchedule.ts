import type { ModelProvider } from "@reintersect/database";
import {
  DEFAULT_RESET_MINUTE,
  DEFAULT_WARMUP_WEEKDAYS,
  hasNoSessionWindow,
} from "@reintersect/effect/clientUtils";
import { Array, Duration, Match, Option, pipe } from "effect";
import { groupByProvider, type ProviderRow } from "./providerRow";

export type WeekdayWidth = "narrow" | "short" | "long";

export interface LimitScheduleRecord {
  readonly enabled: boolean;
  readonly resetMinute: number;
  readonly weekdays: ReadonlyArray<number>;
  readonly providers: ReadonlyArray<ModelProvider>;
  readonly timeZone: string;
  readonly nextRunAt: number | null;
}

export interface LimitScheduleDraft {
  readonly enabled: boolean;
  readonly resetMinute: number;
  readonly weekdays: ReadonlyArray<number>;
  readonly providers: ReadonlyArray<ModelProvider>;
  readonly timeZone: string;
}

export interface ScheduleDraftOptions {
  readonly schedule: Option.Option<LimitScheduleRecord>;
  readonly eligible: ReadonlyArray<ModelProvider>;
  readonly browserTimeZone: string;
}

export type WarmupStatus =
  | { readonly kind: "started"; readonly at: number; readonly resetsAt: number }
  | { readonly kind: "alreadyRunning" }
  | { readonly kind: "needsReconnect" }
  | { readonly kind: "limited" }
  | { readonly kind: "noWindow" }
  | { readonly kind: "unverified"; readonly at: number }
  | { readonly kind: "failed"; readonly at: number }
  | { readonly kind: "missed"; readonly at: number };

const RESET_TIME_STEP_MINUTES = 60;

const MINUTES_PER_DAY = 1440;

export const RESET_TIME_OPTIONS: ReadonlyArray<number> = Array.makeBy(
  MINUTES_PER_DAY / RESET_TIME_STEP_MINUTES,
  (index) => index * RESET_TIME_STEP_MINUTES,
);

export const WEEKDAY_ORDER: ReadonlyArray<number> = [1, 2, 3, 4, 5, 6, 0];

const WARMUP_STATUS_FRESH_FOR = Duration.hours(24);

const REFERENCE_SUNDAY = 4;

const CLOCK = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

const weekdayFormat = (width: WeekdayWidth) =>
  new Intl.DateTimeFormat("en-US", { weekday: width, timeZone: "UTC" });

const WEEKDAY_FORMATS = {
  narrow: weekdayFormat("narrow"),
  short: weekdayFormat("short"),
  long: weekdayFormat("long"),
} satisfies Record<WeekdayWidth, Intl.DateTimeFormat>;

export const minuteLabel = (minute: number) => CLOCK.format(Date.UTC(1970, 0, 1, 0, minute));

export const weekdayLabel = (weekday: number, width: WeekdayWidth) =>
  WEEKDAY_FORMATS[width].format(Date.UTC(1970, 0, REFERENCE_SUNDAY + weekday));

export const hasSessionWindow = (row: ProviderRow) => !hasNoSessionWindow(row);

export const eligibleProviders = (rows: ReadonlyArray<ProviderRow>) =>
  pipe(
    groupByProvider(rows),
    Array.filter((group) => Array.some(group.accounts, hasSessionWindow)),
    Array.map((group) => group.provider),
  );

export const scheduleDraft = ({ schedule, eligible, browserTimeZone }: ScheduleDraftOptions) =>
  Option.match(schedule, {
    onNone: (): LimitScheduleDraft => ({
      enabled: false,
      resetMinute: DEFAULT_RESET_MINUTE,
      weekdays: DEFAULT_WARMUP_WEEKDAYS,
      providers: eligible,
      timeZone: browserTimeZone,
    }),
    onSome: (stored): LimitScheduleDraft => ({
      enabled: stored.enabled,
      resetMinute: stored.resetMinute,
      weekdays: stored.weekdays,
      providers: Option.liftPredicate(
        Array.intersection(eligible, stored.providers),
        Array.isNonEmptyReadonlyArray,
      ).pipe(Option.getOrElse(() => eligible)),
      timeZone: browserTimeZone,
    }),
  });

export const warmupStatus = (row: ProviderRow, now: number) =>
  Option.all([Option.fromNullable(row.warmupOutcome), Option.fromNullable(row.warmupAt)]).pipe(
    Option.filter(([, warmupAt]) =>
      Duration.lessThanOrEqualTo(
        Duration.millis(now - warmupAt.getTime()),
        WARMUP_STATUS_FRESH_FOR,
      ),
    ),
    Option.map(([outcome, warmupAt]) => {
      const at = warmupAt.getTime();

      return Match.value(outcome).pipe(
        Match.when("Started", () =>
          Option.match(Option.fromNullable(row.warmupResetsAt), {
            onNone: (): WarmupStatus => ({ kind: "unverified", at }),
            onSome: (resetsAt): WarmupStatus => ({
              kind: "started",
              at,
              resetsAt: resetsAt.getTime(),
            }),
          }),
        ),
        Match.when("AlreadyRunning", (): WarmupStatus => ({ kind: "alreadyRunning" })),
        Match.when("NeedsReconnect", (): WarmupStatus => ({ kind: "needsReconnect" })),
        Match.when("Limited", (): WarmupStatus => ({ kind: "limited" })),
        Match.when("NoSessionWindow", (): WarmupStatus => ({ kind: "noWindow" })),
        Match.when("Unverified", (): WarmupStatus => ({ kind: "unverified", at })),
        Match.when("Failed", (): WarmupStatus => ({ kind: "failed", at })),
        Match.when("Missed", (): WarmupStatus => ({ kind: "missed", at })),
        Match.exhaustive,
      );
    }),
  );
