import type { UsageSnapshot } from "@reintersect/effect/ai";
import type {
  ClaudeRateLimitInfo,
  ClaudeWindow,
  CodexLimit,
  CodexRateLimits,
  CodexWindow,
  HarnessAccountSignal,
} from "./harnessAccountSignalSchemas";
import { familyLabel } from "@reintersect/effect/services";
import { Array, Data, HashSet, Match, Option, Order, pipe, type Record } from "effect";

const SWITCH_EARLY_PERCENT = 95;
const FULL_PERCENT = 100;
const CODEX_ACCOUNT_LIMIT_ID = "codex";
const CODEX_REACHED_MARKERS = ["usage_limit_reached", "rate_limit_reached"];

export type HarnessLimitScope = "account" | { readonly modelFamily: string };

export type HarnessAccountDecision = Data.TaggedEnum<{
  Continue: Record.ReadonlyRecord<never, never>;
  SwitchEarly: Record.ReadonlyRecord<never, never>;
  Limited: { readonly resetsAt: Option.Option<Date>; readonly scope: HarnessLimitScope };
}>;

export const HarnessAccountDecision = Data.taggedEnum<HarnessAccountDecision>();

interface ObservedLimit {
  readonly scope: HarnessLimitScope;
  readonly resetsAt: Option.Option<number>;
}

interface ObservedWindow extends ObservedLimit {
  readonly usedPercent: number;
}

interface SignalReading {
  readonly usage: Option.Option<UsageSnapshot>;
  readonly windows: readonly ObservedWindow[];
  readonly reached: Option.Option<ObservedLimit>;
  readonly onOverage: boolean;
  readonly warning: boolean;
  readonly allowed: boolean;
}

const toDate = (seconds: number) => new Date(seconds * 1000);

const fractionPercent = (fraction: number) => Math.round(fraction * 10_000) / 100;

const familyScope = (family: string): HarnessLimitScope => ({ modelFamily: family });

export const familyOf = (scope: HarnessLimitScope) =>
  scope === "account" ? Option.none<string>() : Option.some(scope.modelFamily);

const claudeTypeScope = (
  type: ClaudeRateLimitInfo["rateLimitType"],
  family: Option.Option<string>,
) =>
  Match.value(type).pipe(
    Match.when("seven_day_opus", () => Option.some(familyScope("opus"))),
    Match.when("seven_day_sonnet", () => Option.some(familyScope("sonnet"))),
    Match.when("seven_day_overage_included", () => Option.map(family, familyScope)),
    Match.orElse(() => Option.some<HarnessLimitScope>("account")),
  );

const claudeWindow = (scope: HarnessLimitScope, { utilization, resetsAt }: ClaudeWindow) => ({
  scope,
  usedPercent: fractionPercent(utilization),
  resetsAt: Option.some(resetsAt),
});

const claudeUsageWindow = ({ utilization, resetsAt }: ClaudeWindow) => ({
  usedPercent: fractionPercent(utilization),
  resetsAt: Option.some(toDate(resetsAt)),
});

const scopedUsage = (windows: readonly ObservedWindow[]) =>
  pipe(
    windows,
    Array.filterMap(({ scope, usedPercent, resetsAt }) =>
      Option.map(familyOf(scope), (family) => ({
        family,
        label: familyLabel(family),
        usedPercent,
        resetsAt: Option.map(resetsAt, toDate),
      })),
    ),
    Array.dedupeWith((left, right) => left.family === right.family),
  );

const readClaude = (info: ClaudeRateLimitInfo, family: Option.Option<string>): SignalReading => {
  const scope = claudeTypeScope(info.rateLimitType, family);
  const unified = Option.fromNullable(info.unifiedWindows);
  const session = Option.flatMap(unified, ({ five_hour }) => Option.fromNullable(five_hour));
  const weekly = Option.flatMap(unified, ({ seven_day }) => Option.fromNullable(seven_day));
  const included = Option.all({
    includedFamily: family,
    window: Option.flatMap(unified, ({ seven_day_overage_included }) =>
      Option.fromNullable(seven_day_overage_included),
    ),
  });
  const onOverage =
    info.isUsingOverage === true ||
    (info.status === "rejected" &&
      (info.overageStatus === "allowed" || info.overageStatus === "allowed_warning"));
  const limiting = Option.all({ scope, utilization: Option.fromNullable(info.utilization) }).pipe(
    Option.map(({ scope: limitScope, utilization }) => ({
      scope: limitScope,
      usedPercent: fractionPercent(utilization),
      resetsAt: Option.fromNullable(info.resetsAt),
    })),
  );
  const windows = Array.getSomes([
    Option.map(session, (window) => claudeWindow("account", window)),
    Option.map(weekly, (window) => claudeWindow("account", window)),
    Option.map(included, ({ includedFamily, window }) =>
      claudeWindow(familyScope(includedFamily), window),
    ),
    limiting,
  ]);

  return {
    usage: Option.map(unified, () => ({
      session: Option.map(session, claudeUsageWindow),
      weekly: Option.map(weekly, claudeUsageWindow),
      scoped: scopedUsage(windows),
      usingExtraUsage: onOverage,
      planType: Option.none(),
    })),
    windows,
    reached: Option.map(scope, (limitScope) => ({
      scope: limitScope,
      resetsAt: Option.fromNullable(info.resetsAt),
    })).pipe(Option.filter(() => info.status === "rejected" && !onOverage)),
    onOverage,
    warning: info.status === "allowed_warning" && Option.contains(scope, "account"),
    allowed: info.status !== "rejected",
  };
};

const codexScope = (
  limitId: string | undefined,
  family: Option.Option<string>,
): HarnessLimitScope =>
  limitId === undefined || limitId === CODEX_ACCOUNT_LIMIT_ID
    ? "account"
    : familyScope(Option.getOrElse(family, () => limitId));

const codexUsageWindow = ({ usedPercent, resetsAt }: CodexWindow) => ({
  usedPercent,
  resetsAt: Option.map(Option.fromNullable(resetsAt), toDate),
});

const readCodexRateLimits = (
  event: CodexRateLimits,
  family: Option.Option<string>,
): SignalReading => {
  const scope = codexScope(event.limitId, family);
  const windows = Array.map(
    Array.getSomes([Option.fromNullable(event.primary), Option.fromNullable(event.secondary)]),
    ({ usedPercent, resetsAt }) => ({
      scope,
      usedPercent,
      resetsAt: Option.fromNullable(resetsAt),
    }),
  );
  const exhausted = Array.some(windows, ({ usedPercent }) => usedPercent >= FULL_PERCENT);
  const onOverage = exhausted && event.hasCredits === true;
  const reachedType = Option.fromNullable(event.rateLimitReachedType).pipe(
    Option.filter((reached) =>
      Array.some(CODEX_REACHED_MARKERS, (marker) => reached.includes(marker)),
    ),
  );
  const session = Option.map(Option.fromNullable(event.session), codexUsageWindow);
  const weekly = Option.map(Option.fromNullable(event.weekly), codexUsageWindow);

  return {
    usage: Option.some({
      session,
      weekly,
      scoped: [],
      usingExtraUsage: onOverage,
      planType: Option.fromNullable(event.planType),
    }).pipe(
      Option.filter(() => scope === "account" && (Option.isSome(session) || Option.isSome(weekly))),
    ),
    windows,
    reached: Option.map(reachedType, () => ({ scope, resetsAt: Option.none() })).pipe(
      Option.filter(() => !onOverage),
    ),
    onOverage,
    warning: false,
    allowed: !exhausted && Option.isNone(reachedType),
  };
};

const readCodexLimit = (event: CodexLimit, family: Option.Option<string>): SignalReading => {
  const scope = codexScope(event.limitId, family);
  const resetsAt = Option.fromNullable(event.resetsAt);

  return {
    usage: Option.none(),
    windows: Option.toArray(
      Option.map(Option.fromNullable(event.usedPercent), (usedPercent) => ({
        scope,
        usedPercent,
        resetsAt,
      })),
    ),
    reached: Option.some({ scope, resetsAt }).pipe(
      Option.filter(() => event.kind === "usage_limit" || !event.willRetry),
    ),
    onOverage: false,
    warning: false,
    allowed: false,
  };
};

const limitedBy = (scope: HarnessLimitScope, limits: readonly ObservedLimit[]) =>
  HarnessAccountDecision.Limited({
    scope,
    resetsAt: pipe(
      Array.filterMap(limits, ({ resetsAt }) => resetsAt),
      Array.match({
        onEmpty: () => Option.none(),
        onNonEmpty: (resets) => Option.some(toDate(Array.max(resets, Order.number))),
      }),
    ),
  });

const decide = ({ windows, reached, onOverage, warning }: SignalReading) => {
  const exhausted = Array.filter(
    windows,
    ({ usedPercent }) => !onOverage && usedPercent >= FULL_PERCENT,
  );
  const limits = Array.appendAll(Option.toArray(reached), exhausted);
  const accountLimits = Array.filter(limits, ({ scope }) => scope === "account");
  const familyLimits = Array.filterMap(limits, ({ scope, resetsAt }) =>
    Option.map(familyOf(scope), (family) => ({ family, scope, resetsAt })),
  );
  const nearLimit =
    onOverage ||
    warning ||
    Array.some(
      windows,
      ({ scope, usedPercent }) => scope === "account" && usedPercent >= SWITCH_EARLY_PERCENT,
    );

  if (Array.isNonEmptyReadonlyArray(accountLimits)) return limitedBy("account", accountLimits);

  return Option.match(Array.head(familyLimits), {
    onSome: ({ family, scope }) =>
      limitedBy(
        scope,
        Array.filter(familyLimits, (limit) => limit.family === family),
      ),
    onNone: () =>
      nearLimit ? HarnessAccountDecision.SwitchEarly() : HarnessAccountDecision.Continue(),
  });
};

export const readHarnessAccountSignal = (
  signal: HarnessAccountSignal,
  family: Option.Option<string>,
) => {
  const reading = Match.valueTags(signal, {
    ClaudeRateLimit: ({ rate_limit_info }) => readClaude(rate_limit_info, family),
    CodexRateLimits: (event) => readCodexRateLimits(event, family),
    CodexLimit: (event) => readCodexLimit(event, family),
  });

  return {
    usage: reading.usage,
    allowed: reading.allowed,
    decision: decide(reading),
    resets: HashSet.fromIterable(
      Array.filterMap(
        [...reading.windows, ...Option.toArray(reading.reached)],
        ({ resetsAt }) => resetsAt,
      ),
    ),
  };
};
