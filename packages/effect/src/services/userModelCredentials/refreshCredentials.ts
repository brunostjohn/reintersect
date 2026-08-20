import type { ModelProvider } from "@reintersect/database";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/index";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { Effect, Option } from "effect";
import {
  recordRefreshFailure,
  updateSpecifics,
} from "#services/userModelCredentials/persistCredentials";
import { readCredentials } from "#services/userModelCredentials/readCredentials";
import {
  isRefreshContended,
  refreshContended,
  withRefreshLock,
} from "#services/userModelCredentials/refreshLock";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export interface RefreshCredentialsOptions<MP extends ModelProvider> {
  readonly userId: string;
  readonly provider: MP;
  readonly adapter: UserModelCredentialsAdapter<MP>;
  readonly specifics: SpecificsWithoutDBAKeys<MP>;
}

export const refreshCredentials = Effect.fn("userModelCredentials.refreshCredentials")(function* <
  MP extends ModelProvider,
>({ userId, provider, adapter, specifics }: RefreshCredentialsOptions<MP>) {
  const refreshUnderLock = Effect.gen(function* () {
    const current = yield* readCredentials({ userId, provider });

    if (Option.isNone(current)) return { specifics };

    const stillStale = yield* adapter.needsRefresh(current.value.specifics);

    if (!stillStale) return { specifics: current.value.specifics };

    const exchangeThenPersist = Effect.gen(function* () {
      const outcome = yield* adapter.refreshTokenIfExpired(current.value.specifics).pipe(
        Effect.tapError(() =>
          recordRefreshFailure({ userId, provider }).pipe(
            logAndIgnoreFailure({
              label: "userModelCredentials.refreshCredentials.recordRefreshFailure",
            }),
          ),
        ),
      );

      yield* updateSpecifics({ userId, provider, specifics: outcome.specifics }).pipe(
        Effect.when(() => outcome.refreshed),
      );

      return { specifics: outcome.specifics };
    });

    return yield* Effect.uninterruptible(exchangeThenPersist);
  });

  const rereadOrFail = Effect.gen(function* () {
    const current = yield* readCredentials({ userId, provider });

    if (Option.isNone(current)) return yield* refreshContended();

    const stillStale = yield* adapter.needsRefresh(current.value.specifics);

    if (stillStale) return yield* refreshContended();

    return { specifics: current.value.specifics };
  });

  return yield* withRefreshLock({ provider, userId }, refreshUnderLock).pipe(
    Effect.catchTag("UserModelCredentialsProviderError", (error) =>
      isRefreshContended(error) ? rereadOrFail : Effect.fail(error),
    ),
  );
});
