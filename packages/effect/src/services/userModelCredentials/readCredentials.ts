import type { ModelProvider } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import {
  dbFailure,
  MODEL_AUTH_SPECIFICS_SELECT,
  modelProviderToSpecificsKey,
} from "#services/userModelCredentials/utils";
import {
  type CredentialOwner,
  credentialOwnerWhere,
  type SpecificsWithoutDBAKeys,
} from "#types/modelAuth";

export interface ReadCredentialsOptions<MP extends ModelProvider> {
  readonly owner: CredentialOwner;
  readonly provider: MP;
  readonly accountId: string;
}

export const readCredentials = Effect.fn("userModelCredentials.readCredentials")(function* <
  MP extends ModelProvider,
>({ owner, provider, accountId }: ReadCredentialsOptions<MP>) {
  const db = yield* PrismaService;

  const specificsKey = modelProviderToSpecificsKey<MP>(provider);

  const row = yield* db.thirdPartyModelAuth
    .findFirst({
      where: { id: accountId, ...credentialOwnerWhere(owner), provider },
      select: MODEL_AUTH_SPECIFICS_SELECT,
    })
    .pipe(Effect.mapError(dbFailure), Effect.map(Option.fromNullable));

  return Option.flatMap(row, (credentials) =>
    Option.map(Option.fromNullable(credentials[specificsKey]), (specifics) => ({
      id: credentials.id,
      provider: credentials.provider as MP,
      specifics: specifics as unknown as SpecificsWithoutDBAKeys<MP>,
    })),
  );
});
