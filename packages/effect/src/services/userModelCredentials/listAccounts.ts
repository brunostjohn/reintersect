import type { Prisma } from "@reintersect/database";
import type { ListAccountsOptions, ModelAccount } from "#types/modelAuth";
import { type ModelProvider, PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { dbFailure } from "#services/userModelCredentials/utils";

const MODEL_ACCOUNT_SELECT = {
  id: true,
  provider: true,
  createdAt: true,
  refreshFailedAt: true,
  limitedUntil: true,
  sessionUsedPercent: true,
  sessionResetsAt: true,
  weeklyUsedPercent: true,
  weeklyResetsAt: true,
  usingExtraUsage: true,
  usageObservedAt: true,
  accountKind: true,
  scopedLimits: {
    select: { family: true, label: true, usedPercent: true, resetsAt: true, limitedUntil: true },
    orderBy: { family: "asc" },
  },
} as const satisfies Prisma.ThirdPartyModelAuthSelect;

const usageWindow = (usedPercent: number | null, resetsAt: Date | null) =>
  Option.map(Option.fromNullable(usedPercent), (percent) => ({
    usedPercent: percent,
    resetsAt: Option.fromNullable(resetsAt),
  }));

export const listAccounts = Effect.fn("UserModelCredentials.listAccounts")(function* ({
  userId,
  credentialsType,
}: ListAccountsOptions<ModelProvider>) {
  const db = yield* PrismaService;

  const rows = yield* db.thirdPartyModelAuth
    .findMany({
      where: { userId, provider: credentialsType },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: MODEL_ACCOUNT_SELECT,
    })
    .pipe(Effect.mapError(dbFailure));

  yield* Effect.annotateCurrentSpan({
    "model_accounts.provider": credentialsType,
    "model_accounts.count": rows.length,
  });

  return Array.map(
    rows,
    (row) =>
      ({
        id: row.id,
        provider: row.provider,
        createdAt: row.createdAt,
        refreshFailedAt: Option.fromNullable(row.refreshFailedAt),
        limitedUntil: Option.fromNullable(row.limitedUntil),
        session: usageWindow(row.sessionUsedPercent, row.sessionResetsAt),
        weekly: usageWindow(row.weeklyUsedPercent, row.weeklyResetsAt),
        usingExtraUsage: row.usingExtraUsage,
        usageObservedAt: Option.fromNullable(row.usageObservedAt),
        kind: Option.fromNullable(row.accountKind),
        scoped: Array.map(row.scopedLimits, (limit) => ({
          family: limit.family,
          label: limit.label,
          usedPercent: Option.fromNullable(limit.usedPercent),
          resetsAt: Option.fromNullable(limit.resetsAt),
          limitedUntil: Option.fromNullable(limit.limitedUntil),
        })),
      }) satisfies ModelAccount,
  );
});
