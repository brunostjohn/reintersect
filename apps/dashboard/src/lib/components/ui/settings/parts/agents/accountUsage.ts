import type { ProviderRow, ScopedLimit } from "./providerRow";
import { Array, Duration, Match, Number, Option, Record } from "effect";

export type MeterWindow =
  | { readonly kind: "session" }
  | { readonly kind: "weekly" }
  | { readonly kind: "scoped"; readonly family: string; readonly label: string };

export type MeterTone = "normal" | "warning" | "critical";

export type AccountStatus = "needsReconnect" | "limited" | "modelLimited" | "extraUsage" | "ok";

export type AccountLabel =
  | { readonly kind: "personal" }
  | { readonly kind: "organization"; readonly name: string | null };

export interface MeterReading {
  readonly percent: number;
  readonly resetsAt: Date | null;
  readonly tone: MeterTone;
}

export type AccountMeter = MeterWindow & MeterReading;

export interface ModelLimit {
  readonly label: string;
  readonly until: Date;
}

export interface AccountUsage {
  readonly meters: readonly AccountMeter[];
  readonly status: AccountStatus;
  readonly limitedUntil: Date | null;
  readonly modelLimit: ModelLimit | null;
  readonly staleSince: Date | null;
  readonly hasUsage: boolean;
  readonly planLabel: string | null;
  readonly accountLabel: AccountLabel | null;
}

export const SESSION_WINDOW: MeterWindow = { kind: "session" };

export const WEEKLY_WINDOW: MeterWindow = { kind: "weekly" };

const STALE_AFTER = Duration.hours(1);

const WARNING_FROM = 80;

const CRITICAL_FROM = 100;

const PLAN_LABELS: Record.ReadonlyRecord<string, string> = {
  max_20x: "Max 20x", // i18n-ignore: product name
  max_5x: "Max 5x", // i18n-ignore: product name
  max: "Max", // i18n-ignore: product name
  pro: "Pro", // i18n-ignore: product name
  plus: "Plus", // i18n-ignore: product name
  team: "Team", // i18n-ignore: product name
  business: "Business", // i18n-ignore: product name
  enterprise: "Enterprise", // i18n-ignore: product name
};

const clampPercent = Number.clamp({ minimum: 0, maximum: 100 });

const isAfter = (date: Date, now: Date) => date.getTime() > now.getTime();

export const meterKey = (window: MeterWindow) =>
  window.kind === "scoped" ? `scoped:${window.family}` : window.kind;

export const scopedWindow = (limit: Pick<ScopedLimit, "family" | "label">): MeterWindow => ({
  kind: "scoped",
  family: limit.family,
  label: limit.label,
});

export const toneOf = (percent: number, limited: boolean) =>
  Match.value(percent).pipe(
    Match.when(
      (value) => limited || value >= CRITICAL_FROM,
      (): MeterTone => "critical",
    ),
    Match.when(
      (value) => value >= WARNING_FROM,
      (): MeterTone => "warning",
    ),
    Match.orElse((): MeterTone => "normal"),
  );

export const planLabel = (row: ProviderRow) =>
  Option.fromNullable(row.planName).pipe(
    Option.orElse(() =>
      Option.fromNullable(row.planType).pipe(
        Option.flatMap((plan) => Record.get(PLAN_LABELS, plan.toLowerCase())),
      ),
    ),
    Option.getOrNull,
  );

const accountLabel = (row: ProviderRow) =>
  Match.value(row.accountKind).pipe(
    Match.when("Personal", (): AccountLabel => ({ kind: "personal" })),
    Match.when(
      "Organization",
      (): AccountLabel => ({ kind: "organization", name: row.organizationName }),
    ),
    Match.orElse(() => null),
  );

const softenForExtraUsage = (tone: MeterTone, extraUsage: boolean) =>
  extraUsage && tone === "critical" ? "warning" : tone;

interface ReadMeterOptions {
  readonly window: MeterWindow;
  readonly usedPercent: number | null;
  readonly resetsAt: Date | null;
  readonly blocked: boolean;
  readonly extraUsage: boolean;
  readonly now: Date;
}

const readMeter = ({ window, usedPercent, resetsAt, blocked, extraUsage, now }: ReadMeterOptions) =>
  Option.fromNullable(usedPercent).pipe(
    Option.map((used): AccountMeter => {
      const resetPassed = resetsAt !== null && !isAfter(resetsAt, now);
      const percent = resetPassed ? 0 : Math.round(clampPercent(used));

      return {
        ...window,
        percent,
        resetsAt: resetPassed ? null : resetsAt,
        tone: softenForExtraUsage(toneOf(percent, blocked), extraUsage),
      };
    }),
  );

const familyLimit = (limit: ScopedLimit, now: Date) =>
  Option.fromNullable(limit.limitedUntil).pipe(
    Option.filter((until) => isAfter(until, now)),
    Option.orElse(() =>
      Option.fromNullable(limit.resetsAt).pipe(
        Option.filter(
          (resetsAt) => isAfter(resetsAt, now) && (limit.usedPercent ?? 0) >= CRITICAL_FROM,
        ),
      ),
    ),
    Option.map((until): ModelLimit => ({ label: limit.label, until })),
  );

export const accountUsage = (row: ProviderRow, now: Date): AccountUsage => {
  const limitedUntil = Option.fromNullable(row.limitedUntil).pipe(
    Option.filter((until) => isAfter(until, now)),
  );
  const limited = Option.isSome(limitedUntil);
  const modelLimit = Array.findFirst(row.scopedLimits, (limit) => familyLimit(limit, now));

  const accountMeters = Array.getSomes([
    readMeter({
      window: SESSION_WINDOW,
      usedPercent: row.sessionUsedPercent,
      resetsAt: row.sessionResetsAt,
      blocked: false,
      extraUsage: row.usingExtraUsage,
      now,
    }),
    readMeter({
      window: WEEKLY_WINDOW,
      usedPercent: row.weeklyUsedPercent,
      resetsAt: row.weeklyResetsAt,
      blocked: false,
      extraUsage: row.usingExtraUsage,
      now,
    }),
  ]);
  const scopedMeters = Array.filterMap(row.scopedLimits, (limit) =>
    readMeter({
      window: scopedWindow(limit),
      usedPercent: limit.usedPercent,
      resetsAt: limit.resetsAt,
      blocked: Option.isSome(familyLimit(limit, now)),
      extraUsage: false,
      now,
    }),
  );

  const status = Match.value({
    reconnect: row.needsReconnect,
    limited,
    modelLimited: Option.isSome(modelLimit),
    extra: row.usingExtraUsage,
  }).pipe(
    Match.when({ reconnect: true }, (): AccountStatus => "needsReconnect"),
    Match.when({ limited: true }, (): AccountStatus => "limited"),
    Match.when({ modelLimited: true }, (): AccountStatus => "modelLimited"),
    Match.when({ extra: true }, (): AccountStatus => "extraUsage"),
    Match.orElse((): AccountStatus => "ok"),
  );

  const staleSince = Option.fromNullable(row.usageObservedAt).pipe(
    Option.filter(
      (observed) => now.getTime() - observed.getTime() > Duration.toMillis(STALE_AFTER),
    ),
  );

  return {
    meters: Array.appendAll(accountMeters, scopedMeters),
    status,
    limitedUntil: Option.getOrNull(limitedUntil),
    modelLimit: Option.getOrNull(modelLimit),
    staleSince: Option.getOrNull(staleSince),
    hasUsage: row.usageObservedAt !== null,
    planLabel: planLabel(row),
    accountLabel: accountLabel(row),
  };
};

const SAME_DAY_CLOCK = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

const WEEKDAY_CLOCK = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
});

export const formatLimitedUntil = (until: Date, now: Date) =>
  until.toDateString() === now.toDateString()
    ? SAME_DAY_CLOCK.format(until)
    : WEEKDAY_CLOCK.format(until);
