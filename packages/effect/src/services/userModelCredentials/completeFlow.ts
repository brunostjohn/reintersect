import type { ModelProvider } from "@reintersect/database";
import type { AuthorizationGrant } from "#schema/authorizationGrant";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/index";
import type { DeviceAuthProgress, SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { Clock, Effect, Option } from "effect";
import {
  UserModelCredentialsAdapterDeviceCodeExpiredCause,
  UserModelCredentialsAdapterError,
} from "#errors/index";
import { persistCredentials } from "#services/userModelCredentials/persistCredentials";
import {
  clearSessions,
  readDeviceSession,
  readOauthSession,
} from "#services/userModelCredentials/setupSession";

const emailOf = <MP extends ModelProvider>(specifics: SpecificsWithoutDBAKeys<MP>) =>
  Option.fromNullable(
    "email" in specifics && typeof specifics.email === "string" ? specifics.email : null,
  );

export interface CompleteFlowOptions<MP extends ModelProvider> {
  readonly provider: MP;
  readonly userId: string;
  readonly adapter: UserModelCredentialsAdapter<MP>;
}

export interface CompletePasteFlowOptions<MP extends ModelProvider>
  extends CompleteFlowOptions<MP> {
  readonly grant: AuthorizationGrant;
}

export const completePasteFlow = Effect.fn("UserModelCredentials.completeFlow.paste")(function* <
  MP extends ModelProvider,
>({ provider, userId, adapter, grant }: CompletePasteFlowOptions<MP>) {
  const { state, verifier } = yield* readOauthSession({ provider, userId });

  const specifics = yield* adapter.completeCallback(grant, verifier, state);

  yield* persistCredentials({ userId, provider, specifics });
  yield* clearSessions({ provider, userId });

  return { email: emailOf(specifics) };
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

  yield* persistCredentials({ userId, provider, specifics });
  yield* clearSessions({ provider, userId });

  return { _tag: "Authorized", email: emailOf(specifics) } satisfies DeviceAuthProgress;
});
