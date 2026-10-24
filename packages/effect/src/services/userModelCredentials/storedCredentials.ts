import type { ModelProvider } from "@reintersect/database";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/index";
import type { CredentialOwner } from "#types/modelAuth";
import { Effect, Option } from "effect";
import { recordIdentity } from "#services/userModelCredentials/accountState";
import { readCredentials } from "#services/userModelCredentials/readCredentials";
import { refreshCredentials } from "#services/userModelCredentials/refreshCredentials";

export interface StoredAccountOptions<MP extends ModelProvider> {
  readonly owner: CredentialOwner;
  readonly provider: MP;
  readonly accountId: string;
  readonly adapter: UserModelCredentialsAdapter<MP>;
}

export const readFreshCredentials = Effect.fn("UserModelCredentials.readFreshCredentials")(
  function* <MP extends ModelProvider>({
    owner,
    provider,
    accountId,
    adapter,
  }: StoredAccountOptions<MP>) {
    const stored = yield* readCredentials({ owner, provider, accountId });

    if (Option.isNone(stored)) return Option.none();

    const shouldRefresh = yield* adapter.needsRefresh(stored.value.specifics);

    const specifics = shouldRefresh
      ? (yield* refreshCredentials({
          owner,
          accountId,
          provider,
          adapter,
          specifics: stored.value.specifics,
        })).specifics
      : stored.value.specifics;

    return Option.some({ ...stored.value, specifics });
  },
);

export const refreshStoredIdentity = Effect.fn("UserModelCredentials.refreshStoredIdentity")(
  function* <MP extends ModelProvider>(options: StoredAccountOptions<MP>) {
    const credentials = yield* readFreshCredentials(options);

    if (Option.isNone(credentials)) return false;

    const identity = yield* options.adapter.fetchIdentity(credentials.value.specifics);

    if (Option.isNone(identity)) return false;

    return yield* recordIdentity({
      owner: options.owner,
      accountId: options.accountId,
      provider: options.provider,
      identity: identity.value,
    });
  },
);
