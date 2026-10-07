import type { ConnectViewGatePurpose } from "@reintersect/effect/schema/connectView";
import type { ConnectViewPathOptions } from "@reintersect/effect/schema/permalinkUrls";
import { HttpApiClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { Api } from "@reintersect/backend/client";
import { Effect, Schema } from "effect";
import { viewFailures, withReadTimeout } from "$lib/server/connectApi";
import { sharedBackendUrl } from "$lib/server/deployment";

export class SharedConnectSignInRequiredError extends Schema.TaggedError<SharedConnectSignInRequiredError>()(
  "SharedConnectSignInRequiredError",
  {},
) {}

export class SharedConnectNotOnRosterError extends Schema.TaggedError<SharedConnectNotOnRosterError>()(
  "SharedConnectNotOnRosterError",
  { displayName: Schema.String },
) {}

const signInRequired = () => Effect.fail(new SharedConnectSignInRequiredError());

const bearerClient = (token: string) =>
  Effect.map(HttpClient.HttpClient, HttpClient.mapRequest(HttpClientRequest.bearerToken(token)));

const viewAuthClient = (httpClient: HttpClient.HttpClient) =>
  Effect.flatMap(Effect.orDie(sharedBackendUrl), (baseUrl) =>
    HttpApiClient.group(Api, { group: "ConnectViewAuth", baseUrl, httpClient }),
  );

export interface ReadConnectViewGateOptions extends ConnectViewPathOptions {
  readonly purpose: ConnectViewGatePurpose;
}

export const readConnectViewGate = Effect.fn("shared.connect.viewer.gate")(function* ({
  purpose,
  ...path
}: ReadConnectViewGateOptions) {
  const client = yield* Effect.flatMap(HttpClient.HttpClient, viewAuthClient);

  return yield* client.gate({ path, urlParams: { purpose } }).pipe(withReadTimeout);
}, Effect.catchTags(viewFailures));

export interface RedeemConnectViewHandoffOptions {
  readonly handoff: string;
  readonly binding: string;
}

export const redeemConnectViewHandoff = Effect.fn("shared.connect.viewer.handoff")(
  function* (payload: RedeemConnectViewHandoffOptions) {
    const client = yield* Effect.flatMap(HttpClient.HttpClient, viewAuthClient);

    return yield* client.redeemHandoff({ payload }).pipe(withReadTimeout);
  },
  Effect.catchTags({
    ...viewFailures,
    ConnectViewSignInRequiredError: signInRequired,
    ConnectViewNotOnRosterError: ({ displayName }) =>
      Effect.fail(new SharedConnectNotOnRosterError({ displayName })),
  }),
);

export interface ConnectViewSessionOptions {
  readonly view: ConnectViewPathOptions;
  readonly token: string;
}

export const signOutConnectView = Effect.fn("shared.connect.viewer.signOut")(function* ({
  view,
  token,
}: ConnectViewSessionOptions) {
  const client = yield* Effect.flatMap(bearerClient(token), viewAuthClient);

  yield* client.signOut({ path: view }).pipe(withReadTimeout);
}, Effect.catchTags(viewFailures));

export const startConnectViewConversion = Effect.fn("shared.connect.viewer.start")(
  function* ({ view, token }: ConnectViewSessionOptions) {
    const httpClient = yield* bearerClient(token);
    const baseUrl = yield* Effect.orDie(sharedBackendUrl);

    const client = yield* HttpApiClient.group(Api, { group: "ConnectView", baseUrl, httpClient });

    return yield* client.start({ path: view }).pipe(withReadTimeout);
  },
  Effect.catchTags({
    ...viewFailures,
    ConnectViewSignInRequiredError: signInRequired,
    ConnectViewNotOnRosterError: signInRequired,
  }),
);
