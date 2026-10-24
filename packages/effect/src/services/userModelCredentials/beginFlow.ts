import type { ModelProvider } from "@reintersect/database";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/index";
import type { CredentialOwner, SetupFlow, SetupFlowKind } from "#types/modelAuth";
import { Duration, Effect, Option } from "effect";
import {
  UserModelCredentialsFailedToGeneratePKCECause,
  UserModelCredentialsProviderError,
} from "#errors/index";
import { DEVICE_CODE_TTL } from "#services/userModelCredentials/adapters/codex/constants";
import { isDeviceAuthUnavailable } from "#services/userModelCredentials/failures";
import { putDeviceSession, putOauthSession } from "#services/userModelCredentials/setupSession";
import { generatePkce, generateState } from "#utils/pkce";

const PASTE_SESSION_TTL = Duration.days(1);

export interface BeginFlowOptions<MP extends ModelProvider> {
  readonly provider: MP;
  readonly userId: string;
  readonly owner: CredentialOwner;
  readonly adapter: UserModelCredentialsAdapter<MP>;
}

const beginPasteFlow = Effect.fn("UserModelCredentials.beginFlow.paste")(function* <
  MP extends ModelProvider,
>({ provider, userId, owner, adapter }: BeginFlowOptions<MP>) {
  const pkce = yield* generatePkce.pipe(
    Effect.mapError(
      (e) =>
        new UserModelCredentialsProviderError({
          cause: new UserModelCredentialsFailedToGeneratePKCECause({
            originalError: Option.some(e),
          }),
        }),
    ),
  );

  const state = generateState();

  const authoriseUrl = yield* adapter.buildAuthorizeUrl(pkce, state);

  yield* putOauthSession({
    provider,
    userId,
    owner,
    state,
    verifier: pkce.verifier,
    ttl: PASTE_SESSION_TTL,
  });

  return {
    _tag: "Paste",
    authoriseUrl: authoriseUrl.toString(),
    callback: adapter.pasteCallback,
  } satisfies SetupFlow;
});

const beginDeviceFlow = Effect.fn("UserModelCredentials.beginFlow.device")(function* <
  MP extends ModelProvider,
>({
  provider,
  userId,
  owner,
  deviceAuth,
}: Omit<BeginFlowOptions<MP>, "adapter"> & {
  readonly deviceAuth: NonNullable<UserModelCredentialsAdapter<MP>["deviceAuth"]>;
}) {
  const { deviceAuthId, userCode, verificationUrl, intervalSeconds } =
    yield* deviceAuth.requestUserCode();

  const { expiresAt } = yield* putDeviceSession({
    provider,
    userId,
    owner,
    deviceAuthId,
    userCode,
    verificationUrl,
    intervalSeconds,
    ttl: DEVICE_CODE_TTL,
  });

  return {
    _tag: "Device",
    userCode,
    verificationUrl,
    intervalSeconds,
    expiresAt,
  } satisfies SetupFlow;
});

export interface StartFlowOptions<MP extends ModelProvider> extends BeginFlowOptions<MP> {
  readonly preferredFlow: SetupFlowKind | undefined;
}

export const startFlow = Effect.fn("UserModelCredentials.beginFlow.start")(function* <
  MP extends ModelProvider,
>({ preferredFlow, ...options }: StartFlowOptions<MP>) {
  const deviceAuth = Option.fromNullable(options.adapter.deviceAuth);

  if (preferredFlow === "Paste" || Option.isNone(deviceAuth)) {
    return yield* beginPasteFlow(options);
  }

  return yield* beginDeviceFlow({ ...options, deviceAuth: deviceAuth.value }).pipe(
    Effect.catchIf(isDeviceAuthUnavailable, () => beginPasteFlow(options)),
  );
});
