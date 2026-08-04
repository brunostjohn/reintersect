import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Effect, Match, Option, pipe } from "effect";
import {
  UserModelCredentialsAdapterDeviceAuthUnavailableCause,
  UserModelCredentialsAdapterError,
} from "#errors/index";
import { DeviceTokenResponseSchema, DeviceUserCodeResponseSchema } from "#schema/codex";
import {
  CLIENT_ID,
  DEVICE_API_BASE,
  DEVICE_POLL_FALLBACK_INTERVAL_SECONDS,
  DEVICE_VERIFICATION_URL,
} from "#services/userModelCredentials/adapters/codex/constants";
import { wrapRequestEffectErrors } from "#services/userModelCredentials/adapters/utils";

export interface DeviceUserCode {
  readonly deviceAuthId: string;
  readonly userCode: string;
  readonly verificationUrl: string;
  readonly intervalSeconds: number;
}

export type DevicePollResult =
  | { readonly _tag: "Pending" }
  | {
      readonly _tag: "Authorized";
      readonly authorizationCode: string;
      readonly codeVerifier: string;
    };

const PENDING: DevicePollResult = { _tag: "Pending" };

const PENDING_STATUSES = new Set([403, 404, 429]);

const deviceAuthUnavailable = (reason: string) =>
  new UserModelCredentialsAdapterError({
    cause: new UserModelCredentialsAdapterDeviceAuthUnavailableCause({
      originalError: Option.some(new Error(reason)),
    }),
  });

const jsonPost = (url: string, body: Record<string, string>) =>
  HttpClientRequest.post(url).pipe(
    HttpClientRequest.setHeaders({
      "Content-Type": "application/json",
      Accept: "application/json",
    }),
    HttpClientRequest.bodyJson(body),
    wrapRequestEffectErrors,
  );

const resolveIntervalSeconds = (interval: number | string | undefined) =>
  pipe(
    Match.value(interval),
    Match.when(Match.number, (seconds) => Option.some(seconds)),
    Match.when(Match.string, (seconds) => Option.some(Number.parseInt(seconds.trim(), 10))),
    Match.orElse(() => Option.none<number>()),
    Option.filter((seconds) => Number.isFinite(seconds) && seconds > 0),
    Option.getOrElse(() => DEVICE_POLL_FALLBACK_INTERVAL_SECONDS),
  );

export const requestUserCode = Effect.fn("CodexAdapter.deviceAuth.requestUserCode")(function* () {
  const client = yield* HttpClient.HttpClient;

  const request = yield* jsonPost(`${DEVICE_API_BASE}/deviceauth/usercode`, {
    client_id: CLIENT_ID,
  });

  const response = yield* client.execute(request).pipe(wrapRequestEffectErrors);

  if (response.status === 404) {
    return yield* Effect.fail(
      deviceAuthUnavailable("OpenAI does not have device login enabled for this client."),
    );
  }

  const { deviceAuthId, userCode, usercode, interval } = yield* HttpClientResponse.schemaBodyJson(
    DeviceUserCodeResponseSchema,
  )(response).pipe(wrapRequestEffectErrors);

  const resolvedUserCode = userCode ?? usercode;

  if (!(deviceAuthId && resolvedUserCode)) {
    return yield* Effect.fail(
      deviceAuthUnavailable("OpenAI's device code response was missing required fields."),
    );
  }

  return {
    deviceAuthId,
    userCode: resolvedUserCode,
    verificationUrl: DEVICE_VERIFICATION_URL,
    intervalSeconds: resolveIntervalSeconds(interval),
  } satisfies DeviceUserCode;
});

export const pollUserCode = Effect.fn("CodexAdapter.deviceAuth.pollUserCode")(function* (
  deviceAuthId: string,
  userCode: string,
) {
  const client = yield* HttpClient.HttpClient;

  const request = yield* jsonPost(`${DEVICE_API_BASE}/deviceauth/token`, {
    device_auth_id: deviceAuthId,
    user_code: userCode,
  });

  const response = yield* client.execute(request).pipe(wrapRequestEffectErrors);

  if (PENDING_STATUSES.has(response.status)) return PENDING;

  const { authorizationCode, codeVerifier } =
    yield* HttpClientResponse.schemaBodyJson(DeviceTokenResponseSchema)(response).pipe(
      wrapRequestEffectErrors,
    );

  if (!(authorizationCode && codeVerifier)) return PENDING;

  return { _tag: "Authorized", authorizationCode, codeVerifier } satisfies DevicePollResult;
});
