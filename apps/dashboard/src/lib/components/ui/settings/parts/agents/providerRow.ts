import type { ModelAccountKind, ModelProvider } from "@reintersect/database";
import type { ModelWarmupOutcome } from "@reintersect/database/zero";
import { Array, Match, Option, Order } from "effect";

export const providerDisplayName = (provider: ModelProvider) =>
  Match.value(provider).pipe(
    Match.when("AnthropicClaudeCode", () => "Claude Code"), // i18n-ignore: product name
    Match.when("OpenAICodex", () => "OpenAI Codex"), // i18n-ignore: product name
    Match.exhaustive,
  );

type Timestamp = number | Date | null | undefined;

export interface ScopedLimitRecord {
  readonly family: string;
  readonly label: string;
  readonly usedPercent?: number | null;
  readonly resetsAt?: Timestamp;
  readonly limitedUntil?: Timestamp;
}

export interface ScopedLimit {
  readonly family: string;
  readonly label: string;
  readonly usedPercent: number | null;
  readonly resetsAt: Date | null;
  readonly limitedUntil: Date | null;
}

export interface ConnectedProviderRecord {
  readonly id: string;
  readonly provider: ModelProvider;
  readonly accountEmail?: string | null;
  readonly refreshFailedAt?: Timestamp;
  readonly createdAt?: Timestamp;
  readonly planType?: string | null;
  readonly sessionUsedPercent?: number | null;
  readonly sessionResetsAt?: Timestamp;
  readonly weeklyUsedPercent?: number | null;
  readonly weeklyResetsAt?: Timestamp;
  readonly usingExtraUsage?: boolean | null;
  readonly usageObservedAt?: Timestamp;
  readonly limitedUntil?: Timestamp;
  readonly accountKind?: ModelAccountKind | null;
  readonly organizationName?: string | null;
  readonly planName?: string | null;
  readonly scopedLimits?: readonly ScopedLimitRecord[];
  readonly warmupDayLocal?: string | null;
  readonly warmupOutcome?: ModelWarmupOutcome | null;
  readonly warmupAt?: Timestamp;
  readonly warmupResetsAt?: Timestamp;
}

export interface ProviderRow {
  readonly id: string;
  readonly provider: ModelProvider;
  readonly accountEmail: string | null;
  readonly connectedAt: Date | null;
  readonly needsReconnect: boolean;
  readonly planType: string | null;
  readonly sessionUsedPercent: number | null;
  readonly sessionResetsAt: Date | null;
  readonly weeklyUsedPercent: number | null;
  readonly weeklyResetsAt: Date | null;
  readonly usingExtraUsage: boolean;
  readonly usageObservedAt: Date | null;
  readonly limitedUntil: Date | null;
  readonly accountKind: ModelAccountKind | null;
  readonly organizationName: string | null;
  readonly planName: string | null;
  readonly scopedLimits: readonly ScopedLimit[];
  readonly warmupDayLocal: string | null;
  readonly warmupOutcome: ModelWarmupOutcome | null;
  readonly warmupAt: Date | null;
  readonly warmupResetsAt: Date | null;
}

export const PROVIDER_ORDER: readonly ModelProvider[] = ["AnthropicClaudeCode", "OpenAICodex"];

const KNOWN_FAMILIES: readonly string[] = ["fable", "opus", "sonnet"];

const FAMILY_ORDER = Order.combine(
  Order.mapInput(Order.number, (family: string) =>
    Array.findFirstIndex(KNOWN_FAMILIES, (known) => known === family).pipe(
      Option.getOrElse(() => KNOWN_FAMILIES.length),
    ),
  ),
  Order.string,
);

const OLDEST_FIRST = Order.combine(
  Order.mapInput(Order.number, (row: ProviderRow) =>
    row.connectedAt === null ? Number.POSITIVE_INFINITY : row.connectedAt.getTime(),
  ),
  Order.mapInput(Order.string, (row: ProviderRow) => row.id),
);

const toDate = (value: Timestamp) => {
  if (value instanceof Date) return value;
  if (typeof value === "number") return new Date(value);

  return null;
};

const nonEmpty = (value: string | null | undefined) => {
  const trimmed = value?.trim();

  return trimmed && trimmed.length > 0 ? trimmed : null;
};

export const needsReconnect = (record: ConnectedProviderRecord) =>
  toDate(record.refreshFailedAt) !== null;

export const inFamilyOrder = <A extends { readonly family: string }>(items: readonly A[]) =>
  Array.sort(
    Array.dedupeWith(items, (a, b) => a.family === b.family),
    Order.mapInput(FAMILY_ORDER, (item: A) => item.family),
  );

const toScopedLimit = (record: ScopedLimitRecord): ScopedLimit => ({
  family: record.family,
  label: nonEmpty(record.label) ?? record.family,
  usedPercent: record.usedPercent ?? null,
  resetsAt: toDate(record.resetsAt),
  limitedUntil: toDate(record.limitedUntil),
});

export const toProviderRow = (record: ConnectedProviderRecord): ProviderRow => ({
  id: record.id,
  provider: record.provider,
  accountEmail: nonEmpty(record.accountEmail),
  connectedAt: toDate(record.createdAt),
  needsReconnect: needsReconnect(record),
  planType: nonEmpty(record.planType),
  sessionUsedPercent: record.sessionUsedPercent ?? null,
  sessionResetsAt: toDate(record.sessionResetsAt),
  weeklyUsedPercent: record.weeklyUsedPercent ?? null,
  weeklyResetsAt: toDate(record.weeklyResetsAt),
  usingExtraUsage: record.usingExtraUsage === true,
  usageObservedAt: toDate(record.usageObservedAt),
  limitedUntil: toDate(record.limitedUntil),
  accountKind: record.accountKind ?? null,
  organizationName: nonEmpty(record.organizationName),
  planName: nonEmpty(record.planName),
  scopedLimits: inFamilyOrder(Array.map(record.scopedLimits ?? [], toScopedLimit)),
  warmupDayLocal: nonEmpty(record.warmupDayLocal),
  warmupOutcome: record.warmupOutcome ?? null,
  warmupAt: toDate(record.warmupAt),
  warmupResetsAt: toDate(record.warmupResetsAt),
});

export const groupByProvider = (rows: readonly ProviderRow[]) =>
  Array.filterMap(PROVIDER_ORDER, (provider) =>
    Option.liftPredicate(
      Array.sort(
        Array.filter(rows, (row) => row.provider === provider),
        OLDEST_FIRST,
      ),
      Array.isNonEmptyReadonlyArray,
    ).pipe(Option.map((accounts) => ({ provider, accounts }))),
  );
