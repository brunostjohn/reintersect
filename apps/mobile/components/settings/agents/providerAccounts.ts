import type { ModelProvider } from "@reintersect/database";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";
import { Array, Number as EffectNumber, Match, Option, Order } from "effect";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";

export type ProviderAccountRecord = QueryResultType<typeof queries.ai.modelProviders>[number];

export type MeterTone = "normal" | "warning" | "critical";

export type AccountStatus = "needsReconnect" | "limited" | "modelLimited" | "extraUsage" | "ok";

export interface AccountMeter {
  key: string;
  label: string;
  percent: number;
  resetsAt: number | null;
  tone: MeterTone;
}

export interface ProviderAccount {
  id: string;
  provider: ModelProvider;
  accountName: string;
  kindLabel: string | null;
  planLabel: string | null;
  accessibleName: string;
  status: AccountStatus;
  statusLabel: string | null;
  meters: AccountMeter[];
  hasUsage: boolean;
}

interface ReadMeterOptions {
  key: string;
  label: string;
  usedPercent: number | null | undefined;
  resetsAt: number | null | undefined;
  blocked: boolean;
  extraUsage: boolean;
  now: number;
}

export const PROVIDERS: readonly ModelProvider[] = ["AnthropicClaudeCode", "OpenAICodex"];

const WARNING_FROM = 80;
const CRITICAL_FROM = 100;
const clampPercent = EffectNumber.clamp({ minimum: 0, maximum: 100 });

export const providerName = (provider: ModelProvider) =>
  Match.value(provider).pipe(
    Match.when("AnthropicClaudeCode", () => m.mobile_agent_provider_claude_code()),
    Match.when("OpenAICodex", () => m.mobile_agent_provider_openai_codex()),
    Match.exhaustive,
  );

const toneOf = (percent: number, blocked: boolean, extraUsage: boolean): MeterTone => {
  if (blocked || percent >= CRITICAL_FROM) return extraUsage ? "warning" : "critical";
  if (percent >= WARNING_FROM) return "warning";
  return "normal";
};

const readMeter = ({
  key,
  label,
  usedPercent,
  resetsAt,
  blocked,
  extraUsage,
  now,
}: ReadMeterOptions) =>
  Option.fromNullable(usedPercent).pipe(
    Option.map((used): AccountMeter => {
      const resetPassed = resetsAt != null && resetsAt <= now;
      const percent = resetPassed ? 0 : Math.round(clampPercent(used));
      return {
        key,
        label,
        percent,
        resetsAt: resetPassed ? null : (resetsAt ?? null),
        tone: toneOf(percent, blocked, extraUsage),
      };
    }),
  );

const future = (value: number | null | undefined, now: number) =>
  Option.fromNullable(value).pipe(Option.filter((time) => time > now));

export const accountClock = (time: number, now: number) => {
  const date = new Date(time);
  const sameDay = date.toDateString() === new Date(now).toDateString();
  return date.toLocaleString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    ...CLOCK_HOUR_OPTIONS,
    ...(sameDay ? {} : { weekday: "short" as const }),
  });
};

export const formatResetIn = (resetsAt: number, now: number) => {
  const seconds = Math.round((resetsAt - now) / 1000);
  if (seconds <= 0) return m.common_time_now();
  if (seconds < 60) return m.agents_activity_error_resets_in_seconds({ count: seconds });
  if (seconds < 3600) return m.common_time_in_minutes({ count: Math.round(seconds / 60) });
  if (seconds < 86_400) return m.common_time_in_hours({ count: Math.round(seconds / 3600) });
  return m.agents_activity_error_resets_in_days({ count: Math.round(seconds / 86_400) });
};

const statusLabel = (status: AccountStatus, record: ProviderAccountRecord, now: number) =>
  Match.value(status).pipe(
    Match.when("needsReconnect", () => m.common_status_needs_reconnection()),
    Match.when("limited", () =>
      m.settings_agents_account_limited_until({
        time: accountClock(record.limitedUntil ?? now, now),
      }),
    ),
    Match.when("modelLimited", () => {
      const limit = Array.findFirst(record.scopedLimits ?? [], (scoped) =>
        Option.isSome(future(scoped.limitedUntil, now)),
      );
      return Option.match(limit, {
        onNone: () => null,
        onSome: (scoped) =>
          m.settings_agents_account_model_limited_until({
            label: scoped.label,
            time: accountClock(scoped.limitedUntil ?? now, now),
          }),
      });
    }),
    Match.when("extraUsage", () => m.settings_agents_account_extra_usage()),
    Match.orElse(() => null),
  );

const kindLabel = (record: ProviderAccountRecord) =>
  Match.value(record.accountKind).pipe(
    Match.when("Personal", () => m.settings_agents_account_personal()),
    Match.when("Organization", () => record.organizationName ?? m.settings_agents_account_work()),
    Match.orElse(() => null),
  );

export const accountIdentity = (record: ProviderAccountRecord) => {
  const kind = kindLabel(record);
  const email = record.accountEmail?.trim() || null;
  const identityName = email ?? providerName(record.provider);

  return {
    accountName: email ?? kind ?? identityName,
    kindLabel: email === null ? null : kind,
    planLabel: record.planName?.trim() || null,
    accessibleName:
      kind === null
        ? identityName
        : m.settings_agents_account_with_label({ account: identityName, label: kind }),
  };
};

export const summarizeAccount = (record: ProviderAccountRecord, now: number): ProviderAccount => {
  const extraUsage = record.usingExtraUsage === true;
  const scopedLimits = record.scopedLimits ?? [];
  const modelLimited = scopedLimits.some((scoped) =>
    Option.isSome(future(scoped.limitedUntil, now)),
  );
  const status = Match.value({
    reconnect: record.refreshFailedAt != null,
    limited: Option.isSome(future(record.limitedUntil, now)),
    modelLimited,
    extraUsage,
  }).pipe(
    Match.when({ reconnect: true }, (): AccountStatus => "needsReconnect"),
    Match.when({ limited: true }, (): AccountStatus => "limited"),
    Match.when({ modelLimited: true }, (): AccountStatus => "modelLimited"),
    Match.when({ extraUsage: true }, (): AccountStatus => "extraUsage"),
    Match.orElse((): AccountStatus => "ok"),
  );
  const meters = Array.getSomes([
    readMeter({
      key: "session",
      label: m.settings_agents_usage_session(),
      usedPercent: record.sessionUsedPercent,
      resetsAt: record.sessionResetsAt,
      blocked: false,
      extraUsage,
      now,
    }),
    readMeter({
      key: "weekly",
      label: m.settings_agents_usage_weekly(),
      usedPercent: record.weeklyUsedPercent,
      resetsAt: record.weeklyResetsAt,
      blocked: false,
      extraUsage,
      now,
    }),
    ...scopedLimits.map((scoped) =>
      readMeter({
        key: `scoped:${scoped.family}`,
        label: m.settings_agents_usage_scoped_weekly({ label: scoped.label }),
        usedPercent: scoped.usedPercent,
        resetsAt: scoped.resetsAt,
        blocked: Option.isSome(future(scoped.limitedUntil, now)),
        extraUsage: false,
        now,
      }),
    ),
  ]);

  return {
    id: record.id,
    provider: record.provider,
    ...accountIdentity(record),
    status,
    statusLabel: statusLabel(status, record, now),
    meters,
    hasUsage: record.usageObservedAt != null,
  };
};

const OLDEST_FIRST = Order.mapInput(
  Order.number,
  (record: ProviderAccountRecord) => record.createdAt ?? Number.POSITIVE_INFINITY,
);

export const groupAccounts = (records: readonly ProviderAccountRecord[], now: number) =>
  PROVIDERS.map((provider) => ({
    provider,
    accounts: Array.sort(
      records.filter((record) => record.provider === provider),
      OLDEST_FIRST,
    ).map((record) => summarizeAccount(record, now)),
  })).filter((group) => group.accounts.length > 0);
