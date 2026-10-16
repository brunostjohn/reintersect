import type { HttpClientRequest } from "@effect/platform";
import type { InstallSession } from "#app/handlerClient";
import { HttpClient, HttpClientError, HttpClientResponse } from "@effect/platform";
import { Effect, Redacted, Ref } from "effect";
import { InstallAuth } from "#app/handlerClient";

export const BASE_URL = "https://api.example.com";
export const INSTALL_TOKEN = "reiapp_delivery_secret";
export const INTERACTION_TOKEN = "reiint_interaction_secret";

export interface Recorded {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
}

export interface Reply {
  readonly status: number;
  readonly body?: unknown;
}

export type Responder = (request: Recorded, index: number) => Reply | "network";

const bodyOf = (request: HttpClientRequest.HttpClientRequest) =>
  request.body._tag === "Uint8Array"
    ? JSON.parse(new TextDecoder().decode(request.body.body))
    : undefined;

const webResponse = (reply: Reply) =>
  new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
    status: reply.status,
    headers: { "content-type": "application/json" },
  });

export const fakeHttp = (respond: Responder) =>
  Effect.map(Ref.make<ReadonlyArray<Recorded>>([]), (log) => ({
    requests: Ref.get(log),
    client: HttpClient.make((request, url) =>
      Effect.gen(function* () {
        const recorded = {
          method: request.method,
          url: url.toString(),
          headers: request.headers,
          body: bodyOf(request),
        };
        const previous = yield* Ref.getAndUpdate(log, (all) => [...all, recorded]);
        const reply = respond(recorded, previous.length);

        return yield* reply === "network"
          ? Effect.fail(
              new HttpClientError.RequestError({ request, reason: "Transport", cause: "offline" }),
            )
          : Effect.succeed(HttpClientResponse.fromWeb(request, webResponse(reply)));
      }),
    ),
  }));

export const wireBlock = (overrides: Readonly<Record<string, unknown>> = {}) => ({
  id: "blk_1",
  appId: "app_1",
  type: "launch",
  props: { title: "Launch" },
  state: { status: "open" },
  version: 3,
  final: false,
  summary: "Launch is open",
  circleId: "circle_1",
  conversationId: "conv_1",
  replyId: "rep_1",
  createdAt: "2026-10-05T09:00:00.000Z",
  updatedAt: "2026-10-05T09:00:00.000Z",
  ...overrides,
});

export const apiError = (tag: string, fields: Readonly<Record<string, unknown>> = {}) => ({
  _tag: tag,
  message: "Rejected by the test host.",
  path: [],
  ...fields,
});

export const deliverySession = (interactionBlockId?: string): InstallSession => ({
  installId: "inst_1",
  baseUrl: BASE_URL,
  auth: InstallAuth.Delivery({
    token: Redacted.make(INSTALL_TOKEN),
    expiresAt: new Date("2026-10-05T10:00:00.000Z"),
  }),
  ...(interactionBlockId === undefined
    ? {}
    : {
        interaction: { blockId: interactionBlockId, token: Redacted.make(INTERACTION_TOKEN) },
      }),
});
