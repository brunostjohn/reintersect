import type { ModelProvider } from "@reintersect/database";
import type { AuthorizationGrant } from "#schema/authorizationGrant";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/index";
import type {
  AccountIdentity,
  DeviceAuthProgress,
  SpecificsWithoutDBAKeys,
} from "#types/modelAuth";
import { Clock, Effect, Option } from "effect";
import {
  UserModelCredentialsAdapterDeviceCodeExpiredCause,
  UserModelCredentialsAdapterError,
  type UserModelCredentialsProviderError,
} from "#errors/index";
import {
  findLegacyAccount,
  persistCredentials,
} from "#services/userModelCredentials/persistCredentials";
import {
  clearSessions,
  readDeviceSession,
  readOauthSession,
} from "#services/userModelCredentials/setupSession";
import { refreshStoredIdentity } from "#services/userModelCredentials/storedCredentials";
import { specificsEmail } from "#services/userModelCredentials/utils";

export interface CompleteFlowOptions<MP extends ModelProvider> {
  readonly provider: MP;
  readonly userId: string;
  readonly adapter: UserModelCredentialsAdapter<MP>;
}

export interface CompletePasteFlowOptions<MP extends ModelProvider>
  extends CompleteFlowOptions<MP> {
  readonly grant: AuthorizationGrant;
}

interface PersistConnectionOptions<MP extends ModelProvider> extends CompleteFlowOptions<MP> {
  readonly specifics: SpecificsWithoutDBAKeys<MP>;
}

const persistConnection = Effect.fn("UserModelCredentials.completeFlow.persistConnection")(
  function* <MP extends ModelProvider>({
    provider,
    userId,
    adapter,
    specifics,
  }: PersistConnectionOptions<MP>) {
    const skipLegacy = (
      error: UserModelCredentialsAdapterError | UserModelCredentialsProviderError,
    ) =>
      Effect.logWarning("Keeping a legacy model account whose organization is unknown", {
        provider,
        reason: error.cause._tag,
      });

    const identity = yield* adapter.fetchIdentity(specifics).pipe(
      Effect.catchTag("UserModelCredentialsAdapterError", (error) =>
        Effect.logWarning("Connecting a model account without its identity", {
          provider,
          reason: error.cause._tag,
        }).pipe(Effect.as(Option.none<AccountIdentity>())),
      ),
    );
    const legacy = yield* findLegacyAccount({ userId, provider, specifics, identity });

    yield* Option.match(legacy, {
      onNone: () => Effect.void,
      onSome: (accountId) =>
        refreshStoredIdentity({ userId, provider, accountId, adapter }).pipe(
          Effect.asVoid,
          Effect.catchTags({
            UserModelCredentialsAdapterError: skipLegacy,
            UserModelCredentialsProviderError: skipLegacy,
          }),
        ),
    });

    const { outcome } = yield* persistCredentials({ userId, provider, specifics, identity });

    return outcome;
  },
);

export const completePasteFlow = Effect.fn("UserModelCredentials.completeFlow.paste")(function* <
  MP extends ModelProvider,
>({ provider, userId, adapter, grant }: CompletePasteFlowOptions<MP>) {
  const { state, verifier } = yield* readOauthSession({ provider, userId });

  const specifics = yield* adapter.completeCallback(grant, verifier, state);

  const outcome = yield* persistConnection({ provider, userId, adapter, specifics });
  yield* clearSessions({ provider, userId });

  return { email: specificsEmail(specifics), outcome };
});

const PENDING: DeviceAuthProgress = { _tag: "Pending" };
const EXPIRED: DeviceAuthProgress = { _tag: "Expired" };

export const pollDeviceFlow = Effect.fn("UserModelCredentials.completeFlow.pollDevice")(function* <
  MP extends ModelProvider,
>({ provider, userId, adapter }: CompleteFlowOptions<MP>) {
  const deviceAuth = yield* Option.fromNullable(adapter.deviceAuth).pipe(
    Effect.mapError(
      () =>
        new UserModelCredentialsAdapterError({
          cause: new UserModelCredentialsAdapterDeviceCodeExpiredCause({
            originalError: Option.some(new Error("This provider has no device flow to poll.")),
          }),
        }),
    ),
  );

  const session = yield* readDeviceSession({ provider, userId });

  const now = yield* Clock.currentTimeMillis;

  if (now >= session.expiresAt) {
    yield* clearSessions({ provider, userId });

    return EXPIRED;
  }

  const result = yield* deviceAuth.pollUserCode(session.deviceAuthId, session.userCode);

  if (result._tag === "Pending") return PENDING;

  const specifics = yield* deviceAuth.completeAuthorization(
    result.authorizationCode,
    result.codeVerifier,
  );

  const outcome = yield* persistConnection({ provider, userId, adapter, specifics });
  yield* clearSessions({ provider, userId });

  return {
    _tag: "Authorized",
    email: specificsEmail(specifics),
    outcome,
  } satisfies DeviceAuthProgress;
});
