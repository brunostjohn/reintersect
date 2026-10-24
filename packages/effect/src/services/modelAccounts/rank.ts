import type { AccountScopedLimit, ModelAccount } from "#types/modelAuth";
import { Array, HashSet, Option, Order, pipe } from "effect";

const EXTRA_USAGE_PENALTY = 1000;

export const FULL_PERCENT = 100;

const byAge = Order.combine(
  Order.mapInput(Order.Date, (account: ModelAccount) => account.createdAt),
  Order.mapInput(Order.string, (account: ModelAccount) => account.id),
);

const isAfter = Order.greaterThan(Order.Date);

const hasPassed = Order.lessThanOrEqualTo(Order.Date);

const notYetReset = (resetsAt: Option.Option<Date>, now: Date) =>
  !Option.exists(resetsAt, (reset) => hasPassed(reset, now));

const familyLimit = (account: ModelAccount, family: Option.Option<string>) =>
  Option.flatMap(family, (name) =>
    Array.findFirst(account.scoped, (limit) => limit.family === name),
  );

const familyExhausted = (limit: AccountScopedLimit, now: Date) =>
  Option.exists(limit.limitedUntil, (until) => isAfter(until, now)) ||
  (Option.exists(limit.usedPercent, (used) => used >= FULL_PERCENT) &&
    notYetReset(limit.resetsAt, now));

const exhaustedWindows = (account: ModelAccount) =>
  Array.filter(
    Array.getSomes([account.session, account.weekly]),
    ({ usedPercent }) => !account.usingExtraUsage && usedPercent >= FULL_PERCENT,
  );

const accountExhausted = (account: ModelAccount, now: Date) =>
  Array.some(exhaustedWindows(account), ({ resetsAt }) => notYetReset(resetsAt, now));

export interface UsableAccountsOptions {
  readonly accounts: readonly ModelAccount[];
  readonly now: Date;
  readonly exclude: HashSet.HashSet<string>;
  readonly supportsModel: (accountId: string) => boolean;
  readonly family: Option.Option<string>;
}

export const usableAccounts = ({
  accounts,
  now,
  exclude,
  supportsModel,
  family,
}: UsableAccountsOptions) =>
  Array.filter(
    accounts,
    (account) =>
      !HashSet.has(exclude, account.id) &&
      Option.isNone(account.refreshFailedAt) &&
      !Option.exists(account.limitedUntil, (until) => isAfter(until, now)) &&
      !accountExhausted(account, now) &&
      !Option.exists(familyLimit(account, family), (limit) => familyExhausted(limit, now)) &&
      supportsModel(account.id),
  );

export interface HeadroomScoreOptions {
  readonly account: ModelAccount;
  readonly now: Date;
  readonly family: Option.Option<string>;
}

export const headroomScore = ({ account, now, family }: HeadroomScoreOptions) => {
  const familyWindow = Option.flatMap(familyLimit(account, family), ({ usedPercent, resetsAt }) =>
    Option.map(usedPercent, (used) => ({ usedPercent: used, resetsAt })),
  );
  const usedPercents = pipe(
    Array.getSomes([account.session, account.weekly, familyWindow]),
    Array.filter(({ resetsAt }) => notYetReset(resetsAt, now)),
    Array.map(({ usedPercent }) => usedPercent),
  );

  return Math.max(0, ...usedPercents) + (account.usingExtraUsage ? EXTRA_USAGE_PENALTY : 0);
};

export interface PickByHeadroomOptions {
  readonly accounts: readonly ModelAccount[];
  readonly now: Date;
  readonly family: Option.Option<string>;
}

export const rankByHeadroom = ({ accounts, now, family }: PickByHeadroomOptions) =>
  pipe(
    accounts,
    Array.sort(
      Order.combine(
        Order.mapInput(Order.number, (account: ModelAccount) =>
          headroomScore({ account, now, family }),
        ),
        byAge,
      ),
    ),
  );

export const pickByHeadroom = (options: PickByHeadroomOptions) =>
  Array.head(rankByHeadroom(options));

export const blockedUntil = (account: ModelAccount, family: Option.Option<string>) => {
  const scoped = familyLimit(account, family);

  return pipe(
    Array.getSomes([
      account.limitedUntil,
      Option.flatMap(scoped, ({ limitedUntil }) => limitedUntil),
      Option.flatMap(
        Option.filter(scoped, ({ usedPercent }) =>
          Option.exists(usedPercent, (used) => used >= FULL_PERCENT),
        ),
        ({ resetsAt }) => resetsAt,
      ),
      ...Array.map(exhaustedWindows(account), ({ resetsAt }) => resetsAt),
    ]),
    Array.match({
      onEmpty: () => Option.none<Date>(),
      onNonEmpty: (dates) => Option.some(Array.max(dates, Order.Date)),
    }),
  );
};

export interface EarliestLimitedOptions {
  readonly accounts: readonly ModelAccount[];
  readonly exclude: HashSet.HashSet<string>;
  readonly family: Option.Option<string>;
}

export const earliestLimited = ({ accounts, exclude, family }: EarliestLimitedOptions) =>
  pipe(
    accounts,
    Array.filter(
      (account) => !HashSet.has(exclude, account.id) && Option.isNone(account.refreshFailedAt),
    ),
    Array.sort(
      Order.combine(
        Order.mapInput(Option.getOrder(Order.Date), (account: ModelAccount) =>
          blockedUntil(account, family),
        ),
        byAge,
      ),
    ),
    Array.head,
  );
