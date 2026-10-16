import type { OutboundRequest } from "./workerRuntime";
import { ReintersectAppDeliveryMetadataSchema } from "@reintersect/api/apps";
import { REINTERSECT_APP_INSTALL_REQUEST_HEADER } from "@reintersect/api/apps/runtime";
import { Array, Clock, Effect, Either, Option, Ref, Schema } from "effect";

interface DevInstallToken {
  readonly installId: string;
  readonly token: string;
  readonly expiresAt: Date;
}

const DeliveryMetadataSchema = Schema.parseJson(ReintersectAppDeliveryMetadataSchema);

const allowedHost = (hostname: string, egressHosts: ReadonlyArray<string>) =>
  Array.some(egressHosts, (pattern) =>
    pattern.startsWith("*.") ? hostname.endsWith(pattern.slice(1)) : hostname === pattern,
  );

const egressDenied = (host: string) => ({
  status: 403,
  body: {
    error: "egress_denied",
    message: `reintersect dev blocked a request to ${host}. Add the host to egress in createReintersectApp.`,
  },
});

const requestedInstall = ({ headers }: OutboundRequest) =>
  Option.map(
    Array.findFirst(headers, ([name]) => name === REINTERSECT_APP_INSTALL_REQUEST_HEADER),
    ([, value]) => value,
  );

const usableToken = (
  request: OutboundRequest,
  token: Option.Option<DevInstallToken>,
  now: number,
) =>
  Option.filter(
    token,
    ({ installId, expiresAt }) =>
      expiresAt.getTime() > now &&
      Option.match(requestedInstall(request), {
        onNone: () => true,
        onSome: (requested) => requested === installId,
      }),
  );

const withCredentials = (
  request: OutboundRequest,
  injected: Option.Option<DevInstallToken>,
): OutboundRequest => ({
  ...request,
  headers: [
    ...Array.filter(
      request.headers,
      ([name]) =>
        name !== REINTERSECT_APP_INSTALL_REQUEST_HEADER &&
        (Option.isNone(injected) || name !== "authorization"),
    ),
    ...Option.match(injected, {
      onNone: () => [],
      onSome: ({ token }) => [["authorization", `Bearer ${token}`] as const],
    }),
  ],
});

export const makeDevGateway = Effect.fn("cli.dev.gateway")(function* (baseUrl: string) {
  const egressHosts = yield* Ref.make<ReadonlyArray<string>>([]);
  const devToken = yield* Ref.make(Option.none<DevInstallToken>());

  const apiOrigin = new URL(baseUrl).origin;

  return {
    allow: (hosts: ReadonlyArray<string>) => Ref.set(egressHosts, hosts),
    remember: (deliveryBody: string) =>
      Option.match(Schema.decodeUnknownOption(DeliveryMetadataSchema)(deliveryBody), {
        onNone: () => Effect.void,
        onSome: ({ install, installToken }) =>
          Ref.set(
            devToken,
            Option.some({
              installId: install.id,
              token: installToken.token,
              expiresAt: installToken.expiresAt,
            }),
          ),
      }),
    outbound: Effect.fn("cli.dev.outbound")(function* (request: OutboundRequest) {
      const hosts = yield* Ref.get(egressHosts);
      const token = yield* Ref.get(devToken);
      const now = yield* Clock.currentTimeMillis;

      const url = new URL(request.url);
      const toApi = url.origin === apiOrigin;

      if (!toApi && (url.protocol !== "https:" || !allowedHost(url.hostname, hosts)))
        return Either.left(egressDenied(url.hostname));

      const injected = toApi ? usableToken(request, token, now) : Option.none();

      return Either.right(withCredentials(request, injected));
    }),
  };
});
