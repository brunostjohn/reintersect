import type { UsageSnapshot, UsageWindow } from "#types/modelAuth";
import { ModelProvider } from "@reintersect/database";
import { Array, Match, Option, Order, pipe } from "effect";
import { familyLabel, modelFamily } from "#services/modelAccounts/modelFamily";

const SESSION_WINDOW_MINUTES = 300;
const WEEKLY_WINDOW_MINUTES = 10_080;
const CODEX_SLOTS = ["primary", "secondary"] as const;
const SCOPED_UTILIZATION_HEADER = /^anthropic-ratelimit-unified-7d_([^-]+)-utilization$/;

type AnthropicSpan = "5h" | "7d" | `7d_${string}`;

type CodexSlot = (typeof CODEX_SLOTS)[number];

const byUsedPercent = Order.mapInput(Order.number, ({ usedPercent }: UsageWindow) => usedPercent);

const header = (headers: Headers, name: string) =>
  Option.fromNullable(headers.get(name)).pipe(
    Option.map((value) => value.trim().toLowerCase()),
    Option.filter((value) => value.length > 0),
  );

const numericHeader = (headers: Headers, name: string) =>
  header(headers, name).pipe(Option.map(Number), Option.filter(Number.isFinite));

const epochSecondsHeader = (headers: Headers, name: string) =>
  numericHeader(headers, name).pipe(
    Option.map((seconds) => new Date(seconds * 1000)),
    Option.filter((date) => Number.isFinite(date.getTime())),
  );

const observedUsage = (usage: UsageSnapshot) =>
  Option.some(usage).pipe(
    Option.filter(
      ({ session, weekly, scoped, planType }) =>
        Option.isSome(session) ||
        Option.isSome(weekly) ||
        Array.isNonEmptyReadonlyArray(scoped) ||
        Option.isSome(planType),
    ),
  );

const anthropicWindow = (headers: Headers, span: AnthropicSpan) =>
  numericHeader(headers, `anthropic-ratelimit-unified-${span}-utilization`).pipe(
    Option.map((fraction) => ({
      usedPercent: Math.round(fraction * 10_000) / 100,
      resetsAt: epochSecondsHeader(headers, `anthropic-ratelimit-unified-${span}-reset`),
    })),
  );

const highestScopedWindow = (headers: Headers) =>
  pipe(
    Array.fromIterable(headers.keys()),
    Array.filterMap((name) =>
      pipe(
        Option.fromNullable(SCOPED_UTILIZATION_HEADER.exec(name)),
        Option.flatMap((match) => Array.get(match, 1)),
      ),
    ),
    Array.filterMap((code) => anthropicWindow(headers, `7d_${code}`)),
    Array.match({
      onEmpty: () => Option.none(),
      onNonEmpty: (windows) => Option.some(Array.max(windows, byUsedPercent)),
    }),
  );

const readAnthropicUsage = (headers: Headers, family: Option.Option<string>) => ({
  session: anthropicWindow(headers, "5h"),
  weekly: anthropicWindow(headers, "7d"),
  scoped: pipe(
    Option.all({ family, window: highestScopedWindow(headers) }),
    Option.map(({ family: scopedFamily, window }) => ({
      family: scopedFamily,
      label: familyLabel(scopedFamily),
      ...window,
    })),
    Array.fromOption,
  ),
  usingExtraUsage:
    Option.contains(header(headers, "anthropic-ratelimit-unified-status"), "rejected") &&
    Option.contains(header(headers, "anthropic-ratelimit-unified-overage-status"), "allowed"),
  planType: Option.none(),
});

const codexWindow = (headers: Headers, slot: CodexSlot) =>
  Option.all({
    minutes: numericHeader(headers, `x-codex-${slot}-window-minutes`),
    usedPercent: numericHeader(headers, `x-codex-${slot}-used-percent`),
  }).pipe(
    Option.map(({ minutes, usedPercent }) => ({
      minutes,
      window: { usedPercent, resetsAt: epochSecondsHeader(headers, `x-codex-${slot}-reset-at`) },
    })),
  );

const readCodexUsage = (headers: Headers) => {
  const windows = Array.filterMap(CODEX_SLOTS, (slot) => codexWindow(headers, slot));
  const spanning = (minutes: number) =>
    pipe(
      windows,
      Array.findFirst((candidate) => candidate.minutes === minutes),
      Option.map(({ window }) => window),
    );

  const session = spanning(SESSION_WINDOW_MINUTES);
  const weekly = spanning(WEEKLY_WINDOW_MINUTES);
  const exhausted = Array.some(
    Array.getSomes([session, weekly]),
    ({ usedPercent }) => usedPercent >= 100,
  );

  return {
    session,
    weekly,
    scoped: [],
    usingExtraUsage:
      exhausted && Option.contains(header(headers, "x-codex-credits-has-credits"), "true"),
    planType: header(headers, "x-codex-plan-type"),
  };
};

export interface ReadUsageSnapshotOptions {
  readonly provider: ModelProvider;
  readonly headers: Headers;
  readonly modelId: Option.Option<string>;
}

export const readUsageSnapshot = ({ provider, headers, modelId }: ReadUsageSnapshotOptions) =>
  Match.value(provider).pipe(
    Match.when(ModelProvider.AnthropicClaudeCode, () =>
      readAnthropicUsage(
        headers,
        Option.flatMap(modelId, (id) => modelFamily(provider, id)),
      ),
    ),
    Match.when(ModelProvider.OpenAICodex, () => readCodexUsage(headers)),
    Match.exhaustive,
    observedUsage,
  );
