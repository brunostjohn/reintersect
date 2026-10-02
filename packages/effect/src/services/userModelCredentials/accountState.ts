import type {
  AccountIdentity,
  MarkLimitedOptions,
  MarkRevokedOptions,
  RecordUsageOptions,
  UsageWindow,
} from "#types/modelAuth";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { familyLabel } from "#services/modelAccounts/modelFamily";
import { dbFailure } from "#services/userModelCredentials/utils";

const USAGE_WRITE_INTERVAL = Duration.seconds(30);

const windowColumns = (window: Option.Option<UsageWindow>) => ({
  usedPercent: Option.getOrNull(Option.map(window, ({ usedPercent }) => usedPercent)),
  resetsAt: Option.getOrNull(Option.flatMap(window, ({ resetsAt }) => resetsAt)),
});

export const recordUsage = Effect.fn("UserModelCredentials.recordUsage")(function* ({
  userId,
  accountId,
  usage,
  clearsLimit,
  throttled,
}: RecordUsageOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  const session = windowColumns(usage.session);
  const weekly = windowColumns(usage.weekly);
  const staleBefore = new Date(now - Duration.toMillis(USAGE_WRITE_INTERVAL));
  const stale = { OR: [{ usageObservedAt: null }, { usageObservedAt: { lt: staleBefore } }] };

  const { count } = yield* db.thirdPartyModelAuth
    .updateMany({
      where: { id: accountId, userId, ...(throttled ? stale : {}) },
      data: {
        sessionUsedPercent: session.usedPercent,
        sessionResetsAt: session.resetsAt,
        weeklyUsedPercent: weekly.usedPercent,
        weeklyResetsAt: weekly.resetsAt,
        usingExtraUsage: usage.usingExtraUsage,
        usageObservedAt: new Date(now),
        ...Option.match(usage.planType, {
          onNone: () => ({}),
          onSome: (planType) => ({ planType }),
        }),
        ...(clearsLimit ? { limitedUntil: null } : {}),
      },
    })
    .pipe(Effect.mapError(dbFailure));

  yield* Effect.forEach(
    usage.scoped,
    ({ family, label, usedPercent, resetsAt }) => {
      const observed = {
        label,
        usedPercent,
        resetsAt: Option.getOrNull(resetsAt),
        observedAt: new Date(now),
      };

      return db.modelAccountScopedLimit.upsert({
        where: { authId_family: { authId: accountId, family } },
        create: { authId: accountId, family, ...observed },
        update: { ...observed, ...(clearsLimit ? { limitedUntil: null } : {}) },
      });
    },
    { discard: true },
  ).pipe(
    Effect.when(() => count > 0),
    Effect.mapError(dbFailure),
  );

  yield* Effect.annotateCurrentSpan({
    "model_account.clears_limit": clearsLimit,
    "model_account.throttled": throttled,
    "model_account.usage_written": count > 0,
    "model_account.scoped_limits": usage.scoped.length,
  });
});

interface LimitFamilyOptions {
  readonly userId: string;
  readonly accountId: string;
  readonly until: Date;
  readonly family: string;
}

const limitFamily = Effect.fn("UserModelCredentials.limitFamily")(function* ({
  userId,
  accountId,
  until,
  family,
}: LimitFamilyOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  const owned = yield* db.thirdPartyModelAuth
    .count({ where: { id: accountId, userId } })
    .pipe(Effect.mapError(dbFailure));

  yield* db.modelAccountScopedLimit
    .upsert({
      where: { authId_family: { authId: accountId, family } },
      create: {
        authId: accountId,
        family,
        label: familyLabel(family),
        limitedUntil: until,
        observedAt: new Date(now),
      },
      update: { limitedUntil: until },
    })
    .pipe(
      Effect.when(() => owned > 0),
      Effect.mapError(dbFailure),
    );
});

export const markLimited = Effect.fn("UserModelCredentials.markLimited")(function* ({
  userId,
  accountId,
  until,
  family,
}: MarkLimitedOptions) {
  const db = yield* PrismaService;

  yield* Option.match(family, {
    onNone: () =>
      db.thirdPartyModelAuth
        .updateMany({ where: { id: accountId, userId }, data: { limitedUntil: until } })
        .pipe(Effect.mapError(dbFailure)),
    onSome: (limitedFamily) => limitFamily({ userId, accountId, until, family: limitedFamily }),
  });
});

export const markRevoked = Effect.fn("UserModelCredentials.markRevoked")(function* ({
  userId,
  accountId,
}: MarkRevokedOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* db.thirdPartyModelAuth
    .updateMany({ where: { id: accountId, userId }, data: { refreshFailedAt: new Date(now) } })
    .pipe(Effect.mapError(dbFailure));
});

export const knownIdentityColumns = (identity: AccountIdentity) => ({
  accountKind: Option.getOrUndefined(identity.kind),
  organizationName: Option.getOrUndefined(identity.organizationName),
  planType: Option.getOrUndefined(identity.planType),
  planName: Option.getOrUndefined(identity.planName),
});

export const claudeOrganizationId = (provider: ModelProvider, identity: AccountIdentity) =>
  Option.filter(identity.organizationId, () => provider === ModelProvider.AnthropicClaudeCode);

export const organizationAccountKey = (accountKey: string, organizationId: string) =>
  `${accountKey}:${organizationId}`;

export interface RecordIdentityOptions {
  readonly userId: string;
  readonly accountId: string;
  readonly provider: ModelProvider;
  readonly identity: AccountIdentity;
}

const healAccountKey = Effect.fn("UserModelCredentials.healAccountKey")(function* ({
  userId,
  accountId,
  provider,
  identity,
}: RecordIdentityOptions) {
  const db = yield* PrismaService;

  const organizationId = claudeOrganizationId(provider, identity);

  if (Option.isNone(organizationId)) return;

  const row = yield* db.thirdPartyModelAuth
    .findFirst({ where: { id: accountId, userId }, select: { providerAccountId: true } })
    .pipe(Effect.mapError(dbFailure), Effect.map(Option.fromNullable));
  const bareKey = Option.filter(
    Option.map(row, ({ providerAccountId }) => providerAccountId),
    (key) => !key.includes(":"),
  );

  if (Option.isNone(bareKey)) return;

  yield* db.thirdPartyModelAuth
    .updateMany({
      where: { id: accountId, userId, providerAccountId: bareKey.value },
      data: { providerAccountId: organizationAccountKey(bareKey.value, organizationId.value) },
    })
    .pipe(
      Effect.catchTag("PrismaUniqueConstraintError", () =>
        Effect.logWarning("Keeping the key of a model account whose organization is connected", {
          provider,
          accountId,
        }),
      ),
      Effect.mapError(dbFailure),
    );
});

export const recordIdentity = Effect.fn("UserModelCredentials.recordIdentity")(function* (
  options: RecordIdentityOptions,
) {
  const db = yield* PrismaService;

  const { userId, accountId, identity } = options;
  const known = [identity.kind, identity.organizationName, identity.planType, identity.planName];

  yield* healAccountKey(options);

  if (!Array.some(known, Option.isSome)) return false;

  const { count } = yield* db.thirdPartyModelAuth
    .updateMany({ where: { id: accountId, userId }, data: knownIdentityColumns(identity) })
    .pipe(Effect.mapError(dbFailure));

  yield* Effect.annotateCurrentSpan("model_account.identity_written", count > 0);

  return count > 0;
});
