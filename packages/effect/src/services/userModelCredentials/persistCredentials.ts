import type { PersistAccountRowOptions } from "#services/userModelCredentials/types";
import { createId } from "@paralleldrive/cuid2";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe, String } from "effect";
import {
  claudeOrganizationId,
  knownIdentityColumns,
  organizationAccountKey,
} from "#services/userModelCredentials/accountState";
import { persistWorkspaceCredentials } from "#services/userModelCredentials/persistWorkspaceCredentials";
import { specificsCreate, specificsUpsert } from "#services/userModelCredentials/specificsWrite";
import {
  dbFailure,
  specificsAccountId,
  specificsEmail,
} from "#services/userModelCredentials/utils";
import {
  type AccountIdentity,
  CredentialOwner,
  credentialOwnerWhere,
  type SpecificsWithoutDBAKeys,
} from "#types/modelAuth";

const connectionHealthOf = <MP extends ModelProvider>(specifics: SpecificsWithoutDBAKeys<MP>) => ({
  accountEmail: Option.getOrNull(specificsEmail(specifics)),
  tokenExpiresAt:
    "expiresAt" in specifics && specifics.expiresAt instanceof Date ? specifics.expiresAt : null,
  refreshFailedAt: null,
});

const accountKeyOf = <MP extends ModelProvider>(specifics: SpecificsWithoutDBAKeys<MP>) =>
  specificsAccountId(specifics).pipe(Option.orElse(() => specificsEmail(specifics)));

const organizationIdOf = (provider: ModelProvider, identity: Option.Option<AccountIdentity>) =>
  Option.flatMap(identity, (known) => claudeOrganizationId(provider, known));

interface WorkspaceKeysOptions<MP extends ModelProvider> {
  readonly provider: MP;
  readonly specifics: SpecificsWithoutDBAKeys<MP>;
  readonly accountKey: string;
  readonly providerAccountId: string;
  readonly organizationScoped: boolean;
}

const workspaceKeys = <MP extends ModelProvider>({
  provider,
  specifics,
  accountKey,
  providerAccountId,
  organizationScoped,
}: WorkspaceKeysOptions<MP>) => {
  const login = pipe(
    specificsEmail(specifics),
    Option.map(String.toLowerCase),
    Option.filter(() => provider === ModelProvider.OpenAICodex),
  );

  return {
    providerAccountId: pipe(
      Option.all([specificsAccountId(specifics), login]),
      Option.match({
        onNone: () => providerAccountId,
        onSome: ([chatgptAccountId, loginId]) => `${chatgptAccountId}:${loginId}`,
      }),
    ),
    personalMatch: {
      providerAccountIds: Array.dedupe([providerAccountId, accountKey]),
      accountKeyPrefix: Option.liftPredicate(`${accountKey}:`, () => !organizationScoped),
      login,
    },
  };
};

interface ProviderAccountKey {
  readonly provider: ModelProvider;
  readonly providerAccountId: string;
}

const ownerUnique = (owner: CredentialOwner, key: ProviderAccountKey) =>
  CredentialOwner.$match(owner, {
    User: ({ userId }) => ({ userId_provider_providerAccountId: { userId, ...key } }),
    Workspace: ({ organizationId }) => ({
      organizationId_provider_providerAccountId: { organizationId, ...key },
    }),
  });

interface AccountKeyOptions<MP extends ModelProvider> {
  readonly owner: CredentialOwner;
  readonly provider: MP;
  readonly specifics: SpecificsWithoutDBAKeys<MP>;
  readonly identity: Option.Option<AccountIdentity>;
}

export interface PersistCredentialsOptions<MP extends ModelProvider> extends AccountKeyOptions<MP> {
  readonly connectedByMemberId: Option.Option<string>;
}

export const findLegacyAccount = Effect.fn("UserModelCredentials.findLegacyAccount")(function* <
  MP extends ModelProvider,
>({ owner, provider, specifics, identity }: AccountKeyOptions<MP>) {
  const db = yield* PrismaService;

  const accountKey = accountKeyOf(specifics);

  if (Option.isNone(organizationIdOf(provider, identity)) || Option.isNone(accountKey)) {
    return Option.none<string>();
  }

  const legacy = yield* db.thirdPartyModelAuth
    .findUnique({
      where: ownerUnique(owner, { provider, providerAccountId: accountKey.value }),
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure), Effect.map(Option.fromNullable));

  return Option.map(legacy, ({ id }) => id);
});

interface PersistUserCredentialsOptions<MP extends ModelProvider>
  extends PersistAccountRowOptions<MP> {
  readonly userId: string;
}

const persistUserCredentials = Effect.fn("UserModelCredentials.persistUserCredentials")(function* <
  MP extends ModelProvider,
>({ userId, provider, providerAccountId, columns, specifics }: PersistUserCredentialsOptions<MP>) {
  const db = yield* PrismaService;

  const key = { userId, provider, providerAccountId };

  const existing = yield* db.thirdPartyModelAuth
    .findUnique({ where: { userId_provider_providerAccountId: key }, select: { id: true } })
    .pipe(Effect.mapError(dbFailure), Effect.map(Option.fromNullable));

  yield* db.thirdPartyModelAuth
    .upsert({
      where: { userId_provider_providerAccountId: key },
      update: { ...columns, ...specificsUpsert(provider, specifics) },
      create: { ...key, ...columns, ...specificsCreate(provider, specifics) },
    })
    .pipe(Effect.mapError(dbFailure));

  return {
    outcome: Option.match(existing, {
      onNone: () => "Added" as const,
      onSome: () => "Updated" as const,
    }),
  };
});

export const persistCredentials = Effect.fn("UserModelCredentials.persistCredentials")(function* <
  MP extends ModelProvider,
>({ owner, connectedByMemberId, provider, specifics, identity }: PersistCredentialsOptions<MP>) {
  const accountKey = Option.getOrElse(accountKeyOf(specifics), () => createId());
  const claudeOrganization = organizationIdOf(provider, identity);
  const row = {
    provider,
    specifics,
    providerAccountId: Option.match(claudeOrganization, {
      onNone: () => accountKey,
      onSome: (organizationId) => organizationAccountKey(accountKey, organizationId),
    }),
    columns: {
      ...connectionHealthOf(specifics),
      ...Option.match(identity, { onNone: () => ({}), onSome: knownIdentityColumns }),
    },
  };

  return yield* CredentialOwner.$match(owner, {
    User: ({ userId }) => persistUserCredentials({ ...row, userId }),
    Workspace: ({ organizationId }) =>
      persistWorkspaceCredentials({
        ...row,
        ...workspaceKeys({
          provider,
          specifics,
          accountKey,
          providerAccountId: row.providerAccountId,
          organizationScoped: Option.isSome(claudeOrganization),
        }),
        organizationId,
        connectedByMemberId,
      }),
  });
});

export interface UpdateSpecificsOptions<MP extends ModelProvider> {
  readonly owner: CredentialOwner;
  readonly accountId: string;
  readonly provider: MP;
  readonly specifics: SpecificsWithoutDBAKeys<MP>;
}

export const updateSpecifics = Effect.fn("UserModelCredentials.updateSpecifics")(function* <
  MP extends ModelProvider,
>({ owner, accountId, provider, specifics }: UpdateSpecificsOptions<MP>) {
  const db = yield* PrismaService;

  yield* db.thirdPartyModelAuth
    .update({
      where: { id: accountId, ...credentialOwnerWhere(owner) },
      data: { ...connectionHealthOf(specifics), ...specificsUpsert(provider, specifics) },
    })
    .pipe(Effect.mapError(dbFailure));
});
