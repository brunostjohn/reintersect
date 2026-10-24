import type { QueryResultType } from "@reintersect/database/zero";
import type { ModelShareReserve } from "@reintersect/effect/schema";
import type { queries } from "@reintersect/zero";
import type { ProviderRow } from "./providerRow";
import type { ProviderSummary } from "./providerSummary";
import {
  DEFAULT_MODEL_SHARE_RESERVE,
  MODEL_SHARE_RESERVE_PERCENTS,
} from "@reintersect/effect/schema";
import { Array, Match, Option, Order, pipe } from "effect";
import { accountUsage } from "./accountUsage";
import { PROVIDER_ORDER, toProviderRow } from "./providerRow";
import { POOL_FROM, providerPool } from "./providerSummary";

export type WorkspaceModelAccountRecord = QueryResultType<
  typeof queries.modelPool.workspaceAccounts
>[number];

export type WorkspaceModelShareRecord = QueryResultType<typeof queries.modelPool.shares>[number];

export type PoolOwner =
  | { readonly kind: "workspace" }
  | {
      readonly kind: "shared";
      readonly sharerName: string;
      readonly sharedByMemberId: string;
      readonly reservePercent: ModelShareReserve;
    };

export interface PoolRow {
  readonly id: string;
  readonly account: ProviderRow;
  readonly owner: PoolOwner;
}

export type PoolStatus =
  | { readonly kind: "ready" }
  | { readonly kind: "limited"; readonly until: Date }
  | { readonly kind: "reconnect" };

export type PoolRowAction = "reconnect" | "changeReserve" | "stopSharing" | "remove";

export interface PoolRowsOptions {
  readonly workspaceAccounts: readonly WorkspaceModelAccountRecord[];
  readonly shares: readonly WorkspaceModelShareRecord[];
}

export interface PoolRowActionsOptions {
  readonly row: PoolRow;
  readonly viewerMemberId: string;
  readonly isAdmin: boolean;
}

const WORKSPACE_OWNER: PoolOwner = { kind: "workspace" };

const FULL_PERCENT = 100;

export const toModelShareReserve = (percent: number) =>
  Array.findFirst(MODEL_SHARE_RESERVE_PERCENTS, (option) => option === percent).pipe(
    Option.getOrElse((): ModelShareReserve => DEFAULT_MODEL_SHARE_RESERVE),
  );

const sharedRow = (share: WorkspaceModelShareRecord) =>
  Option.fromNullable(share.auth).pipe(
    Option.map(
      (auth): PoolRow => ({
        id: share.authId,
        account: toProviderRow(auth),
        owner: {
          kind: "shared",
          sharerName: share.sharedByMember?.user?.name ?? "",
          sharedByMemberId: share.sharedByMemberId,
          reservePercent: toModelShareReserve(share.reservePercent),
        },
      }),
    ),
  );

export const poolRows = ({ workspaceAccounts, shares }: PoolRowsOptions) =>
  Array.appendAll(
    Array.map(
      workspaceAccounts,
      (account): PoolRow => ({
        id: account.id,
        account: toProviderRow(account),
        owner: WORKSPACE_OWNER,
      }),
    ),
    Array.filterMap(shares, sharedRow),
  );

const isFuture = (date: Date, now: Date) => date.getTime() > now.getTime();

const reserveReachedUntil = (account: ProviderRow, reservePercent: number, now: Date) =>
  pipe(
    [
      { usedPercent: account.sessionUsedPercent, resetsAt: account.sessionResetsAt },
      { usedPercent: account.weeklyUsedPercent, resetsAt: account.weeklyResetsAt },
    ],
    Array.filterMap(({ usedPercent, resetsAt }) =>
      Option.fromNullable(resetsAt).pipe(
        Option.filter(
          (reset) => isFuture(reset, now) && (usedPercent ?? 0) >= FULL_PERCENT - reservePercent,
        ),
      ),
    ),
  );

export const poolStatus = (row: PoolRow, now: Date): PoolStatus => {
  const usage = accountUsage(row.account, now);

  if (usage.status === "needsReconnect") return { kind: "reconnect" };

  const reserved =
    row.owner.kind === "shared"
      ? reserveReachedUntil(row.account, row.owner.reservePercent, now)
      : [];

  return pipe(
    Array.appendAll(Option.toArray(Option.fromNullable(usage.limitedUntil)), reserved),
    Array.match({
      onEmpty: (): PoolStatus => ({ kind: "ready" }),
      onNonEmpty: (dates): PoolStatus => ({ kind: "limited", until: Array.max(dates, Order.Date) }),
    }),
  );
};

export const poolRowActions = ({ row, viewerMemberId, isAdmin }: PoolRowActionsOptions) =>
  Match.value(row.owner).pipe(
    Match.when({ kind: "workspace" }, (): readonly PoolRowAction[] =>
      isAdmin ? ["reconnect", "remove"] : [],
    ),
    Match.when(
      { kind: "shared", sharedByMemberId: viewerMemberId },
      (): readonly PoolRowAction[] => ["changeReserve", "stopSharing"],
    ),
    Match.orElse((): readonly PoolRowAction[] => (isAdmin ? ["remove"] : [])),
  );

export const summarizePool = (rows: readonly PoolRow[], now: Date): ProviderSummary => {
  const assessed = Array.map(rows, (row) => ({
    usage: accountUsage(row.account, now),
    status: poolStatus(row, now),
  }));
  const ready = Array.filterMap(assessed, ({ usage, status }) =>
    status.kind === "ready" ? Option.some(usage) : Option.none(),
  );
  const limitedUntil = Array.filterMap(assessed, ({ status }) =>
    status.kind === "limited" ? Option.some(status.until) : Option.none(),
  );
  const needsReconnect = Array.filter(assessed, ({ status }) => status.kind === "reconnect");

  return {
    total: rows.length,
    ready: ready.length,
    limited: limitedUntil.length,
    needsReconnect: needsReconnect.length,
    pool: rows.length >= POOL_FROM ? providerPool({ ready, limitedUntil }) : null,
    nextAccountId: null,
  };
};

export const poolGroups = (rows: readonly PoolRow[], now: Date) =>
  Array.filterMap(PROVIDER_ORDER, (provider) =>
    Option.liftPredicate(
      Array.filter(rows, (row) => row.account.provider === provider),
      Array.isNonEmptyReadonlyArray,
    ).pipe(
      Option.map((providerRows) => ({
        provider,
        rows: providerRows,
        accounts: Array.map(providerRows, (row) => row.account),
        summary: summarizePool(providerRows, now),
      })),
    ),
  );
