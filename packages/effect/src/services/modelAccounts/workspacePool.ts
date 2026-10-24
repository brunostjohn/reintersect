import type {
  PoolAccountSelection,
  RankPoolAccountsOptions,
  ReadWorkspacePoolOptions,
  SelectPoolAccountsOptions,
  WorkspacePoolEntry,
} from "#services/modelAccounts/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, HashSet, Option, pipe } from "effect";
import {
  FULL_PERCENT,
  headroomScore,
  rankByHeadroom,
  usableAccounts,
} from "#services/modelAccounts/rank";
import { MODEL_ACCOUNT_SELECT, toModelAccount } from "#services/userModelCredentials/listAccounts";
import { dbFailure } from "#services/userModelCredentials/utils";
import { CredentialOwner } from "#types/modelAuth";

export const readWorkspacePool = Effect.fn("ModelAccounts.readWorkspacePool")(function* ({
  organizationId,
  provider,
}: ReadWorkspacePoolOptions) {
  const db = yield* PrismaService;

  const healthy = { provider, refreshFailedAt: null };
  const owned = yield* db.thirdPartyModelAuth
    .findMany({
      where: { organizationId, ...healthy },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: MODEL_ACCOUNT_SELECT,
    })
    .pipe(Effect.mapError(dbFailure));
  const shares = yield* db.workspaceModelShare
    .findMany({
      where: {
        organizationId,
        sharedByMember: { organizationId, deactivated: false },
        auth: healthy,
      },
      orderBy: [{ createdAt: "asc" }, { authId: "asc" }],
      select: {
        reservePercent: true,
        sharedByMember: { select: { userId: true } },
        auth: { select: { ...MODEL_ACCOUNT_SELECT, userId: true } },
      },
    })
    .pipe(Effect.mapError(dbFailure));

  const workspace = Array.map(
    owned,
    (row): WorkspacePoolEntry => ({
      owner: CredentialOwner.Workspace({ organizationId }),
      kind: "workspace",
      authId: row.id,
      provider: row.provider,
      reservePercent: Option.none(),
      account: toModelAccount(row),
    }),
  );
  const shared = Array.filterMap(shares, ({ auth, reservePercent, sharedByMember }) =>
    Option.fromNullable(auth.userId).pipe(
      Option.filter((userId) => userId === sharedByMember.userId),
      Option.map(
        (userId): WorkspacePoolEntry => ({
          owner: CredentialOwner.User({ userId }),
          kind: "shared",
          authId: auth.id,
          provider: auth.provider,
          reservePercent: Option.some(reservePercent),
          account: toModelAccount(auth),
        }),
      ),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "model_pool.provider": provider ?? "all",
    "model_pool.workspace": workspace.length,
    "model_pool.shared": shared.length,
  });

  return Array.appendAll(workspace, shared);
});

const rankEntries = ({ entries, now, family, exclude }: RankPoolAccountsOptions) => {
  const usable = usableAccounts({
    accounts: Array.map(entries, ({ account }) => account),
    now,
    exclude,
    supportsModel: () => true,
    family,
  });

  return pipe(
    rankByHeadroom({ accounts: usable, now, family }),
    Array.filterMap((ranked) => Array.findFirst(entries, ({ authId }) => authId === ranked.id)),
  );
};

export const rankPoolAccounts = (options: RankPoolAccountsOptions) => {
  const { entries, now, family } = options;

  const workspace = Array.filter(entries, ({ kind }) => kind === "workspace");
  const shared = Array.filter(
    entries,
    ({ kind, account, reservePercent }) =>
      kind === "shared" &&
      Option.exists(
        reservePercent,
        (reserve) => headroomScore({ account, now, family }) < FULL_PERCENT - reserve,
      ),
  );

  return pipe(
    Array.appendAll(
      rankEntries({ ...options, entries: workspace }),
      rankEntries({ ...options, entries: shared }),
    ),
    Array.map(
      ({ owner, authId, kind }): PoolAccountSelection => ({ owner, accountId: authId, kind }),
    ),
  );
};

export const selectPoolAccounts = Effect.fn("ModelAccounts.selectPoolAccounts")(function* ({
  organizationId,
  provider,
  family,
  exclude = HashSet.empty<string>(),
}: SelectPoolAccountsOptions) {
  const entries = yield* readWorkspacePool({ organizationId, provider });
  const now = new Date(yield* Clock.currentTimeMillis);

  const ranked = rankPoolAccounts({ entries, now, family, exclude });

  yield* Effect.annotateCurrentSpan({
    "model_pool.provider": provider,
    "model_pool.entries": entries.length,
    "model_pool.excluded": HashSet.size(exclude),
    "model_pool.candidates": ranked.length,
  });

  return ranked;
});
