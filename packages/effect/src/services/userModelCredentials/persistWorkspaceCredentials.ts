import type {
  PersistAccountRowOptions,
  PersonalAccountMatch,
} from "#services/userModelCredentials/types";
import { type ModelProvider, PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import {
  ModelAccountConnectedPersonallyError,
  WorkspaceModelAccountLimitError,
} from "#errors/index";
import { WORKSPACE_MODEL_ACCOUNT_LIMIT } from "#schema/modelPool";
import { specificsCreate, specificsUpsert } from "#services/userModelCredentials/specificsWrite";
import { dbFailure } from "#services/userModelCredentials/utils";

interface RefuseNewWorkspaceAccountOptions {
  readonly organizationId: string;
  readonly provider: ModelProvider;
  readonly personalMatch: PersonalAccountMatch;
}

const refuseNewWorkspaceAccount = Effect.fn("UserModelCredentials.refuseNewWorkspaceAccount")(
  function* ({ organizationId, provider, personalMatch }: RefuseNewWorkspaceAccountOptions) {
    const db = yield* PrismaService;

    const { providerAccountIds, accountKeyPrefix, login } = personalMatch;
    const personal = yield* db.thirdPartyModelAuth
      .findFirst({
        where: {
          provider,
          OR: [
            { providerAccountId: { in: [...providerAccountIds] } },
            ...Option.toArray(
              Option.map(accountKeyPrefix, (prefix) => ({
                providerAccountId: { startsWith: prefix },
              })),
            ),
          ],
          ...Option.match(login, {
            onNone: () => ({}),
            onSome: (email) => ({ accountEmail: { equals: email, mode: "insensitive" as const } }),
          }),
          user: { members: { some: { organizationId, deactivated: false } } },
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { user: { select: { name: true } } },
      })
      .pipe(
        Effect.mapError(dbFailure),
        Effect.map((row) =>
          Option.fromNullable(row).pipe(Option.flatMapNullable(({ user }) => user)),
        ),
      );

    if (Option.isSome(personal)) {
      return yield* new ModelAccountConnectedPersonallyError({ memberName: personal.value.name });
    }

    const owned = yield* db.thirdPartyModelAuth
      .count({ where: { organizationId } })
      .pipe(Effect.mapError(dbFailure));

    if (owned >= WORKSPACE_MODEL_ACCOUNT_LIMIT) {
      return yield* new WorkspaceModelAccountLimitError({ limit: WORKSPACE_MODEL_ACCOUNT_LIMIT });
    }
  },
);

export interface PersistWorkspaceCredentialsOptions<MP extends ModelProvider>
  extends PersistAccountRowOptions<MP> {
  readonly organizationId: string;
  readonly connectedByMemberId: Option.Option<string>;
  readonly personalMatch: PersonalAccountMatch;
}

export const persistWorkspaceCredentials = Effect.fn(
  "UserModelCredentials.persistWorkspaceCredentials",
)(function* <MP extends ModelProvider>({
  organizationId,
  connectedByMemberId,
  provider,
  providerAccountId,
  personalMatch,
  columns,
  specifics,
}: PersistWorkspaceCredentialsOptions<MP>) {
  const db = yield* PrismaService;

  const key = { organizationId, provider, providerAccountId };
  const connectedBy = { connectedByMemberId: Option.getOrNull(connectedByMemberId) };

  const outcome = yield* db.$transaction(
    Effect.gen(function* () {
      const existing = yield* db.thirdPartyModelAuth
        .findUnique({
          where: { organizationId_provider_providerAccountId: key },
          select: { id: true },
        })
        .pipe(Effect.mapError(dbFailure), Effect.map(Option.fromNullable));

      yield* refuseNewWorkspaceAccount({ organizationId, provider, personalMatch }).pipe(
        Effect.when(() => Option.isNone(existing)),
      );

      yield* db.thirdPartyModelAuth
        .upsert({
          where: { organizationId_provider_providerAccountId: key },
          update: { ...columns, ...connectedBy, ...specificsUpsert(provider, specifics) },
          create: { ...key, ...connectedBy, ...columns, ...specificsCreate(provider, specifics) },
        })
        .pipe(Effect.mapError(dbFailure));

      return Option.match(existing, {
        onNone: () => "Added" as const,
        onSome: () => "Updated" as const,
      });
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "model_account.provider": provider,
    "model_account.outcome": outcome,
  });

  return { outcome };
});
