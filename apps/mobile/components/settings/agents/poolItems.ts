import type { QueryResultType } from "@reintersect/database/zero";
import type { ModelShareReserve } from "@reintersect/effect/schema";
import type { queries } from "@reintersect/zero";
import type { ProviderAccountRecord } from "@/components/settings/agents/providerAccounts";
import type {
  AccountShare,
  PoolOwner,
  PoolPhase,
  PoolRow,
  PoolRowAction,
  PoolSectionItem,
  PoolStatus,
} from "@/components/settings/agents/types";
import { m } from "@reintersect/copy/messages";
import {
  DEFAULT_MODEL_SHARE_RESERVE,
  MODEL_SHARE_RESERVE_PERCENTS,
  WORKSPACE_MODEL_ACCOUNT_LIMIT,
} from "@reintersect/effect/schema/modelPool";
import { Array, Match, Option, Order, pipe } from "effect";
import { providerName, summarizeAccount } from "@/components/settings/agents/providerAccounts";

export type WorkspaceModelAccountRecord = QueryResultType<
  typeof queries.modelPool.workspaceAccounts
>[number];

export type WorkspaceModelShareRecord = QueryResultType<typeof queries.modelPool.shares>[number];

const FULL_PERCENT = 100;

const WORKSPACE_OWNER: PoolOwner = { kind: "workspace" };

const READY: PoolStatus = { kind: "ready" };

const RECONNECT: PoolStatus = { kind: "reconnect" };

const UNAVAILABLE_SHARE: AccountShare = { kind: "unavailable" };

const SKELETON_ITEMS: readonly PoolSectionItem[] = [
  { kind: "skeleton", key: "skeleton:0" },
  { kind: "skeleton", key: "skeleton:1" },
];

const FAILED_ITEMS: readonly PoolSectionItem[] = [{ kind: "failed", key: "failed" }];

export const toModelShareReserve = (percent: number) =>
  Array.findFirst(MODEL_SHARE_RESERVE_PERCENTS, (option) => option === percent).pipe(
    Option.getOrElse((): ModelShareReserve => DEFAULT_MODEL_SHARE_RESERVE),
  );

interface PoolRecordOptions {
  readonly record: ProviderAccountRecord;
  readonly owner: PoolOwner;
  readonly now: number;
}

const reserveReachedUntil = ({ record, owner, now }: PoolRecordOptions) =>
  owner.kind === "shared"
    ? Array.filterMap(
        [
          { usedPercent: record.sessionUsedPercent, resetsAt: record.sessionResetsAt },
          { usedPercent: record.weeklyUsedPercent, resetsAt: record.weeklyResetsAt },
        ],
        ({ usedPercent, resetsAt }) =>
          Option.fromNullable(resetsAt).pipe(
            Option.filter(
              (reset) => reset > now && (usedPercent ?? 0) >= FULL_PERCENT - owner.reservePercent,
            ),
          ),
      )
    : [];

const poolStatus = (options: PoolRecordOptions): PoolStatus => {
  const { record, now } = options;

  if (record.refreshFailedAt != null) return RECONNECT;

  const limitedUntil = Option.fromNullable(record.limitedUntil).pipe(
    Option.filter((until) => until > now),
  );

  return pipe(
    Array.appendAll(Option.toArray(limitedUntil), reserveReachedUntil(options)),
    Array.match({
      onEmpty: () => READY,
      onNonEmpty: (times): PoolStatus => ({
        kind: "limited",
        until: Array.max(times, Order.number),
      }),
    }),
  );
};

const poolLabel = ({ record, owner }: PoolRecordOptions) =>
  Match.value(owner).pipe(
    Match.when({ kind: "workspace" }, () => ({
      title: record.accountEmail?.trim() || providerName(record.provider),
      qualifier: m.settings_agents_pool_owner_workspace(),
    })),
    Match.when({ kind: "shared" }, ({ sharerName, reservePercent }) => ({
      title: m.settings_agents_pool_shared_by({ name: sharerName }),
      qualifier: m.settings_agents_pool_reserve_kept({ percent: reservePercent }),
    })),
    Match.exhaustive,
  );

const toPoolRow = (options: PoolRecordOptions): PoolRow => ({
  id: options.record.id,
  account: summarizeAccount(options.record, options.now),
  owner: options.owner,
  status: poolStatus(options),
  ...poolLabel(options),
});

const sharedRow = (share: WorkspaceModelShareRecord, now: number) =>
  Option.fromNullable(share.auth).pipe(
    Option.map((record) =>
      toPoolRow({
        record,
        owner: {
          kind: "shared",
          sharerName: share.sharedByMember?.user?.name ?? "",
          sharedByMemberId: share.sharedByMemberId,
          reservePercent: toModelShareReserve(share.reservePercent),
        },
        now,
      }),
    ),
  );

export interface PoolRowsOptions {
  readonly workspaceAccounts: readonly WorkspaceModelAccountRecord[];
  readonly shares: readonly WorkspaceModelShareRecord[];
  readonly now: number;
}

export const poolRows = ({ workspaceAccounts, shares, now }: PoolRowsOptions) =>
  Array.appendAll(
    Array.map(workspaceAccounts, (record) => toPoolRow({ record, owner: WORKSPACE_OWNER, now })),
    Array.filterMap(shares, (share) => sharedRow(share, now)),
  );

export interface PoolRowActionsOptions {
  readonly row: PoolRow;
  readonly viewerMemberId: string;
  readonly isAdmin: boolean;
}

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

export interface PoolStatusLineOptions {
  readonly isAdmin: boolean;
  readonly rowCount: number;
  readonly usable: boolean;
}

export const poolStatusLine = ({ isAdmin, rowCount, usable }: PoolStatusLineOptions) => {
  if (isAdmin) return rowCount === 0 ? m.settings_agents_pool_empty() : null;

  return usable ? m.settings_agents_pool_member_ready() : m.settings_agents_pool_empty();
};

export interface PoolSectionItemsOptions {
  readonly phase: PoolPhase;
  readonly rows: readonly PoolRow[];
  readonly statusLine: string | null;
  readonly viewerMemberId: string;
  readonly isAdmin: boolean;
}

const readyItems = ({
  rows,
  statusLine,
  viewerMemberId,
  isAdmin,
}: PoolSectionItemsOptions): readonly PoolSectionItem[] => [
  ...(statusLine === null ? [] : [{ kind: "status" as const, key: "status", text: statusLine }]),
  ...rows.map((row) => ({
    kind: "row" as const,
    key: `row:${row.id}`,
    row,
    actions: poolRowActions({ row, viewerMemberId, isAdmin }),
  })),
  ...(isAdmin
    ? [
        {
          kind: "add" as const,
          key: "add",
          atLimit:
            Array.filter(rows, (row) => row.owner.kind === "workspace").length >=
            WORKSPACE_MODEL_ACCOUNT_LIMIT,
        },
      ]
    : []),
  { kind: "share", key: "share" },
];

export const poolSectionItems = (options: PoolSectionItemsOptions) =>
  Match.value(options.phase).pipe(
    Match.when("loading", () => SKELETON_ITEMS),
    Match.when("failed", () => FAILED_ITEMS),
    Match.when("ready", () => readyItems(options)),
    Match.exhaustive,
  );

export interface AccountShareOptions {
  readonly share: { readonly reservePercent: number } | undefined;
  readonly workspaceName: string | undefined;
}

export const accountShare = ({ share, workspaceName }: AccountShareOptions): AccountShare => {
  if (share !== undefined) {
    return { kind: "shared", reservePercent: toModelShareReserve(share.reservePercent) };
  }
  if (!workspaceName) return UNAVAILABLE_SHARE;

  return { kind: "unshared", workspaceName };
};

export interface ShareableAccountsOptions<A> {
  readonly accounts: readonly A[];
  readonly shares: readonly { readonly authId: string }[];
  readonly locked: string | null;
}

export const shareableAccounts = <A extends { readonly id: string }>({
  accounts,
  shares,
  locked,
}: ShareableAccountsOptions<A>) =>
  Array.filter(accounts, (account) =>
    locked === null
      ? !Array.some(shares, (share) => share.authId === account.id)
      : account.id === locked,
  );
