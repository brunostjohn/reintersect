import type { ModelProvider } from "@reintersect/database";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/index";
import type { CredentialOwner, SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { Effect, Option } from "effect";
import { markRevoked } from "#services/userModelCredentials/accountState";
import { updateSpecifics } from "#services/userModelCredentials/persistCredentials";
import { readCredentials } from "#services/userModelCredentials/readCredentials";
import { publishCredentialsRefreshed } from "#services/userModelCredentials/refreshEvents";
import {
  isRefreshContended,
  refreshContended,
  withRefreshLock,
} from "#services/userModelCredentials/refreshLock";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export interface RefreshCredentialsOptions<MP extends ModelProvider> {
  readonly owner: CredentialOwner;
  readonly accountId: string;
  readonly provider: MP;
  readonly adapter: UserModelCredentialsAdapter<MP>;
  readonly specifics: SpecificsWithoutDBAKeys<MP>;
}

export const refreshCredentials = Effect.fn("userModelCredentials.refreshCredentials")(function* <
  MP extends ModelProvider,
>({ owner, accountId, provider, adapter, specifics }: RefreshCredentialsOptions<MP>) {
  const refreshUnderLock = Effect.gen(function* () {
    const current = yield* readCredentials({ owner, provider, accountId });

    if (Option.isNone(current)) return { specifics };

    const stillStale = yield* adapter.needsRefresh(current.value.specifics);

    if (!stillStale) return { specifics: current.value.specifics };

    const exchangeThenPersist = Effect.gen(function* () {
      const outcome = yield* adapter.refreshTokenIfExpired(current.value.specifics).pipe(
        Effect.tapError(() =>
          markRevoked({ owner, accountId }).pipe(
            logAndIgnoreFailure({
              label: "userModelCredentials.refreshCredentials.markRevoked",
            }),
          ),
        ),
      );

      yield* updateSpecifics({ owner, accountId, provider, specifics: outcome.specifics }).pipe(
        Effect.when(() => outcome.refreshed),
      );
      yield* publishCredentialsRefreshed(accountId).pipe(
        logAndIgnoreFailure({ label: "userModelCredentials.refreshCredentials.publishRefreshed" }),
        Effect.when(() => outcome.refreshed),
      );

      return { specifics: outcome.specifics };
    });

    return yield* Effect.uninterruptible(exchangeThenPersist);
  });

  const rereadOrFail = Effect.gen(function* () {
    const current = yield* readCredentials({ owner, provider, accountId });

    if (Option.isNone(current)) return yield* refreshContended();

    const stillStale = yield* adapter.needsRefresh(current.value.specifics);

    if (stillStale) return yield* refreshContended();

    return { specifics: current.value.specifics };
  });

  return yield* withRefreshLock({ accountId }, refreshUnderLock).pipe(
    Effect.catchTag("UserModelCredentialsProviderError", (error) =>
      isRefreshContended(error) ? rereadOrFail : Effect.fail(error),
    ),
  );
});
