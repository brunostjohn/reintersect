import type { ModelProvider } from "@reintersect/database";
import type { ProviderAccountRecord } from "@/components/settings/agents/providerAccounts";
import {
  DEFAULT_RESET_MINUTE,
  DEFAULT_WARMUP_WEEKDAYS,
  hasNoSessionWindow,
} from "@reintersect/effect/clientUtils";
import { Array, Duration, Match, Option, Order } from "effect";
import { PROVIDERS } from "@/components/settings/agents/providerAccounts";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";

export type WeekdayWidth = "narrow" | "long";

export interface LimitScheduleRecord {
  readonly enabled: boolean;
  readonly resetMinute: number;
  readonly weekdays: ReadonlyArray<number>;
  readonly providers: ReadonlyArray<ModelProvider>;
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
  readonly timeZone: string;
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

const REFERENCE_SUNDAY = 4;

const WARMUP_STATUS_FRESH_FOR = Duration.hours(24);

export const RESET_TIME_OPTIONS: ReadonlyArray<number> = Array.makeBy(
  MINUTES_PER_DAY / RESET_TIME_STEP_MINUTES,
  (index) => index * RESET_TIME_STEP_MINUTES,
);

export const WEEKDAY_ORDER: ReadonlyArray<number> = [1, 2, 3, 4, 5, 6, 0];

const CLOCK = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
  ...CLOCK_HOUR_OPTIONS,
});

const WEEKDAY_FORMATS = {
  narrow: new Intl.DateTimeFormat(undefined, { weekday: "narrow", timeZone: "UTC" }),
  long: new Intl.DateTimeFormat(undefined, { weekday: "long", timeZone: "UTC" }),
} satisfies Record<WeekdayWidth, Intl.DateTimeFormat>;

export const minuteLabel = (minute: number) => CLOCK.format(Date.UTC(1970, 0, 1, 0, minute));

export const weekdayLabel = (weekday: number, width: WeekdayWidth) =>
  WEEKDAY_FORMATS[width].format(Date.UTC(1970, 0, REFERENCE_SUNDAY + weekday));

const toDate = (value: number | null | undefined) => (value == null ? null : new Date(value));

const hasSessionWindow = (record: ProviderAccountRecord) =>
  !hasNoSessionWindow({
    provider: record.provider,
    usageObservedAt: toDate(record.usageObservedAt),
    sessionUsedPercent: record.sessionUsedPercent ?? null,
    sessionResetsAt: toDate(record.sessionResetsAt),
    weeklyUsedPercent: record.weeklyUsedPercent ?? null,
    weeklyResetsAt: toDate(record.weeklyResetsAt),
  });

export const eligibleProviders = (records: ReadonlyArray<ProviderAccountRecord>) =>
  PROVIDERS.filter((provider) =>
    records.some((record) => record.provider === provider && hasSessionWindow(record)),
  );

export const scheduleDraft = ({ schedule, eligible, timeZone }: ScheduleDraftOptions) =>
  Option.match(schedule, {
    onNone: (): LimitScheduleDraft => ({
      enabled: false,
      resetMinute: DEFAULT_RESET_MINUTE,
      weekdays: DEFAULT_WARMUP_WEEKDAYS,
      providers: eligible,
      timeZone,
    }),
    onSome: (stored): LimitScheduleDraft => ({
      enabled: stored.enabled,
      resetMinute: stored.resetMinute,
      weekdays: stored.weekdays,
      providers: Option.liftPredicate(
        Array.intersection(eligible, stored.providers),
        Array.isNonEmptyReadonlyArray,
      ).pipe(Option.getOrElse(() => eligible)),
      timeZone,
    }),
  });

export const toggleWeekday = (draft: LimitScheduleDraft, weekday: number) =>
  Option.liftPredicate(
    draft.weekdays.includes(weekday)
      ? draft.weekdays.filter((day) => day !== weekday)
      : Array.sort([...draft.weekdays, weekday], Order.number),
    Array.isNonEmptyReadonlyArray,
  ).pipe(Option.map((weekdays): LimitScheduleDraft => ({ ...draft, weekdays })));

export const toggleProvider = (
  draft: LimitScheduleDraft,
  eligible: ReadonlyArray<ModelProvider>,
  provider: ModelProvider,
) =>
  Option.liftPredicate(
    eligible.filter((option) =>
      option === provider ? !draft.providers.includes(provider) : draft.providers.includes(option),
    ),
    Array.isNonEmptyReadonlyArray,
  ).pipe(Option.map((providers): LimitScheduleDraft => ({ ...draft, providers })));

export const warmupStatus = (record: ProviderAccountRecord, now: number) =>
  Option.all([
    Option.fromNullable(record.warmupOutcome),
    Option.fromNullable(record.warmupAt),
  ]).pipe(
    Option.filter(([, at]) =>
      Duration.lessThanOrEqualTo(Duration.millis(now - at), WARMUP_STATUS_FRESH_FOR),
    ),
    Option.map(([outcome, at]) =>
      Match.value(outcome).pipe(
        Match.when("Started", () =>
          Option.match(Option.fromNullable(record.warmupResetsAt), {
            onNone: (): WarmupStatus => ({ kind: "unverified", at }),
            onSome: (resetsAt): WarmupStatus => ({ kind: "started", at, resetsAt }),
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
      ),
    ),
  );
