import type { AccountStatus, AccountUsage } from "./accountUsage";
import type { ProviderRow } from "./providerRow";
import { Array, Match, Option, Order, String } from "effect";
import { accountUsage, planLabel } from "./accountUsage";

const SEARCHABLE_ABOVE = 10;

const EXTRA_USAGE_PENALTY = 1000;

const ATTENTION_RANK = {
  needsReconnect: 0,
  limited: 1,
  modelLimited: 2,
  extraUsage: 3,
  ok: 4,
} satisfies Record<AccountStatus, number>;

interface RankedAccount {
  readonly row: ProviderRow;
  readonly status: AccountStatus;
  readonly liftsAt: number;
  readonly score: number;
}

const liftsAt = (usage: AccountUsage) =>
  Option.fromNullable(
    Match.value(usage.status).pipe(
      Match.when("limited", () => usage.limitedUntil),
      Match.when("modelLimited", () => usage.modelLimit?.until),
      Match.orElse(() => null),
    ),
  ).pipe(
    Option.match({
      onNone: () => Number.POSITIVE_INFINITY,
      onSome: (until) => until.getTime(),
    }),
  );

const rank = (row: ProviderRow, now: Date): RankedAccount => {
  const usage = accountUsage(row, now);
  const busiest = Array.reduce(usage.meters, 0, (max, meter) =>
    meter.kind === "scoped" ? max : Math.max(max, meter.percent),
  );

  return {
    row,
    status: usage.status,
    liftsAt: liftsAt(usage),
    score: busiest + (row.usingExtraUsage ? EXTRA_USAGE_PENALTY : 0),
  };
};

const BY_ROUTING = Order.combineAll([
  Order.mapInput(Order.number, (account: RankedAccount) => account.score),
  Order.mapInput(Order.number, (account: RankedAccount) =>
    account.row.connectedAt === null ? Number.POSITIVE_INFINITY : account.row.connectedAt.getTime(),
  ),
  Order.mapInput(Order.string, (account: RankedAccount) => account.row.id),
]);

const BY_ATTENTION = Order.combineAll([
  Order.mapInput(Order.number, (account: RankedAccount) => ATTENTION_RANK[account.status]),
  Order.mapInput(Order.number, (account: RankedAccount) => account.liftsAt),
  BY_ROUTING,
]);

export const isReadyStatus = (status: AccountStatus) =>
  status !== "needsReconnect" && status !== "limited";

export const orderAccounts = (rows: readonly ProviderRow[], now: Date) =>
  Array.map(
    Array.sort(
      Array.map(rows, (row) => rank(row, now)),
      BY_ATTENTION,
    ),
    (account) => account.row,
  );

export const nextAccountId = (rows: readonly ProviderRow[], now: Date) =>
  Array.head(
    Array.sort(
      Array.filter(
        Array.map(rows, (row) => rank(row, now)),
        (account) => isReadyStatus(account.status),
      ),
      BY_ROUTING,
    ),
  ).pipe(
    Option.map((account) => account.row.id),
    Option.getOrNull,
  );

export const matchesAccountQuery = (row: ProviderRow, query: string) => {
  const needle = String.toLowerCase(String.trim(query));

  return (
    String.isEmpty(needle) ||
    Array.some(
      Array.filterMap([row.accountEmail, row.organizationName, planLabel(row)], (field) =>
        Option.fromNullable(field),
      ),
      (field) => String.includes(needle)(String.toLowerCase(field)),
    )
  );
};

export interface FilterAccountsOptions {
  readonly accounts: readonly ProviderRow[];
  readonly query: string;
}

export const filterAccounts = ({ accounts, query }: FilterAccountsOptions) => {
  const searchable = accounts.length > SEARCHABLE_ABOVE;

  return {
    searchable,
    rows: searchable ? Array.filter(accounts, (row) => matchesAccountQuery(row, query)) : accounts,
  };
};

export interface AccountListOptions extends FilterAccountsOptions {
  readonly now: Date;
}

export const accountList = ({ accounts, now, query }: AccountListOptions) =>
  filterAccounts({ accounts: orderAccounts(accounts, now), query });
