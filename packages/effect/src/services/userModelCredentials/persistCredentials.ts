import type { AccountIdentity, SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { createId } from "@paralleldrive/cuid2";
import { type ModelProvider, PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import {
  claudeOrganizationId,
  knownIdentityColumns,
  organizationAccountKey,
} from "#services/userModelCredentials/accountState";
import { specificsCreate, specificsUpsert } from "#services/userModelCredentials/specificsWrite";
import {
  dbFailure,
  specificsAccountId,
  specificsEmail,
} from "#services/userModelCredentials/utils";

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

export interface PersistCredentialsOptions<MP extends ModelProvider> {
  readonly userId: string;
  readonly provider: MP;
  readonly specifics: SpecificsWithoutDBAKeys<MP>;
  readonly identity: Option.Option<AccountIdentity>;
}

export const findLegacyAccount = Effect.fn("UserModelCredentials.findLegacyAccount")(function* <
  MP extends ModelProvider,
>({ userId, provider, specifics, identity }: PersistCredentialsOptions<MP>) {
  const db = yield* PrismaService;

  const accountKey = accountKeyOf(specifics);

  if (Option.isNone(organizationIdOf(provider, identity)) || Option.isNone(accountKey)) {
    return Option.none<string>();
  }

  const legacy = yield* db.thirdPartyModelAuth
    .findUnique({
      where: {
        userId_provider_providerAccountId: {
          userId,
          provider,
          providerAccountId: accountKey.value,
        },
      },
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure), Effect.map(Option.fromNullable));

  return Option.map(legacy, ({ id }) => id);
});

export const persistCredentials = Effect.fn("UserModelCredentials.persistCredentials")(function* <
  MP extends ModelProvider,
>({ userId, provider, specifics, identity }: PersistCredentialsOptions<MP>) {
  const db = yield* PrismaService;

  const accountKey = Option.getOrElse(accountKeyOf(specifics), () => createId());
  const key = {
    userId,
    provider,
    providerAccountId: Option.match(organizationIdOf(provider, identity), {
      onNone: () => accountKey,
      onSome: (organizationId) => organizationAccountKey(accountKey, organizationId),
    }),
  };
  const columns = {
    ...connectionHealthOf(specifics),
    ...Option.match(identity, { onNone: () => ({}), onSome: knownIdentityColumns }),
  };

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

export interface UpdateSpecificsOptions<MP extends ModelProvider> {
  readonly userId: string;
  readonly accountId: string;
  readonly provider: MP;
  readonly specifics: SpecificsWithoutDBAKeys<MP>;
}

export const updateSpecifics = Effect.fn("UserModelCredentials.updateSpecifics")(function* <
  MP extends ModelProvider,
>({ userId, accountId, provider, specifics }: UpdateSpecificsOptions<MP>) {
  const db = yield* PrismaService;

  yield* db.thirdPartyModelAuth
    .update({
      where: { id: accountId, userId },
      data: { ...connectionHealthOf(specifics), ...specificsUpsert(provider, specifics) },
    })
    .pipe(Effect.mapError(dbFailure));
});
