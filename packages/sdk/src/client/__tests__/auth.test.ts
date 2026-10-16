import { HttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Redacted } from "effect";
import { ReintersectAppTransport } from "#client/auth";
import { ReintersectAppClient } from "#client/effect";
import { makeEffectHandlerClient } from "#client/handler";
import { hostedApp, Launch, pushApp, selfHostedApp } from "./fixtures";
import {
  BASE_URL,
  deliverySession,
  fakeHttp,
  INSTALL_TOKEN,
  INTERACTION_TOKEN,
  type Recorded,
  wireBlock,
} from "./harness";

const issued = { token: "reiapp_minted", expires_at: "2099-01-01T00:00:00Z" };

const respond = ({ url }: Recorded) =>
  url.endsWith("/access-tokens")
    ? { status: 200, body: issued }
    : { status: 200, body: wireBlock() };

const credentialsLess = Effect.withConfigProvider(ConfigProvider.fromMap(new Map()));

const authorizationOf = ({ headers }: Recorded) => headers.authorization;

describe("app client authorization", () => {
  it.effect("uses the delivery install token, and the interaction token on its own block", () =>
    Effect.gen(function* () {
      const host = yield* fakeHttp(() => ({ status: 200, body: wireBlock() }));
      const client = makeEffectHandlerClient(deliverySession("blk_1"));
      const provide = Effect.provideService(ReintersectAppTransport, host.client);

      yield* client.blocks.get(Launch, "blk_1").pipe(provide);
      yield* client.blocks.update(Launch, "blk_1", { state: { status: "shipped" } }).pipe(provide);
      yield* client.blocks.get(Launch, "blk_2").pipe(provide);
      yield* client.blocks
        .insert(Launch, { conversationId: "c", props: { title: "x" } })
        .pipe(provide);
      const requests = yield* host.requests;

      expect(requests.map(authorizationOf)).toEqual([
        `Bearer ${INTERACTION_TOKEN}`,
        `Bearer ${INTERACTION_TOKEN}`,
        `Bearer ${INSTALL_TOKEN}`,
        `Bearer ${INSTALL_TOKEN}`,
      ]);
    }),
  );

  it.effect("exchanges client credentials through the context HTTP client", () =>
    Effect.gen(function* () {
      const host = yield* fakeHttp(respond);
      const client = yield* ReintersectAppClient.make(pushApp, {
        installId: "inst_1",
        baseUrl: BASE_URL,
        clientCredentials: { clientId: "client_1", clientSecret: Redacted.make("shh") },
      }).pipe(Effect.provideService(HttpClient.HttpClient, host.client));

      yield* client.blocks.get(Launch, "blk_1");
      const [mint, read] = yield* host.requests;

      expect(mint).toMatchObject({
        method: "POST",
        url: `${BASE_URL}/v0/apps/installs/inst_1/access-tokens`,
        headers: { authorization: `Basic ${btoa("client_1:shh")}` },
      });
      expect(read && authorizationOf(read)).toBe("Bearer reiapp_minted");
    }),
  );

  it.effect("reads client credentials from the environment", () =>
    Effect.gen(function* () {
      const host = yield* fakeHttp(respond);
      const client = yield* ReintersectAppClient.make(selfHostedApp, {
        installId: "inst_1",
        baseUrl: BASE_URL,
      }).pipe(
        Effect.provideService(HttpClient.HttpClient, host.client),
        Effect.withConfigProvider(
          ConfigProvider.fromMap(
            new Map([
              ["REINTERSECT_APP_CLIENT_ID", "client_env"],
              ["REINTERSECT_APP_CLIENT_SECRET", "env_secret"],
            ]),
          ),
        ),
      );

      yield* client.blocks.get(Launch, "blk_1");
      const [mint] = yield* host.requests;

      expect(mint?.headers.authorization).toBe(`Basic ${btoa("client_env:env_secret")}`);
    }),
  );

  it.effect("sends only the install hint inside the hosted runtime", () =>
    Effect.gen(function* () {
      const host = yield* fakeHttp(respond);
      const client = yield* ReintersectAppClient.make(hostedApp, {
        installId: "inst_7",
        baseUrl: BASE_URL,
      }).pipe(
        Effect.provideService(HttpClient.HttpClient, host.client),
        Effect.withConfigProvider(
          ConfigProvider.fromMap(
            new Map([
              ["REINTERSECT_HOSTED", "1"],
              ["REINTERSECT_APP_CLIENT_ID", "client_1"],
              ["REINTERSECT_APP_CLIENT_SECRET", "unused"],
            ]),
          ),
        ),
      );

      yield* client.blocks.get(Launch, "blk_1");
      const [read] = yield* host.requests;

      expect(read?.headers["reintersect-install-request"]).toBe("inst_7");
      expect(read?.headers).not.toHaveProperty("authorization");
      expect(yield* host.requests).toHaveLength(1);
    }),
  );

  it.effect("needs credentials for a hosted app outside the hosted runtime", () =>
    Effect.gen(function* () {
      const host = yield* fakeHttp(respond);
      const error = yield* ReintersectAppClient.make(hostedApp, { installId: "inst_7" }).pipe(
        Effect.provideService(HttpClient.HttpClient, host.client),
        credentialsLess,
        Effect.flip,
      );

      expect(error).toMatchObject({
        _tag: "ReintersectAppConfigurationError",
        message:
          "Set REINTERSECT_APP_CLIENT_ID and REINTERSECT_APP_CLIENT_SECRET to act for an install.",
      });
    }),
  );

  it.effect("fails to build a self-hosted install client without credentials", () =>
    Effect.gen(function* () {
      const host = yield* fakeHttp(respond);
      const error = yield* ReintersectAppClient.make(selfHostedApp, { installId: "inst_1" }).pipe(
        Effect.provideService(HttpClient.HttpClient, host.client),
        credentialsLess,
        Effect.flip,
      );

      expect(error).toMatchObject({
        _tag: "ReintersectAppConfigurationError",
        variable: "REINTERSECT_APP_CLIENT_SECRET",
      });
    }),
  );

  it.effect("sends a supplied token as a bearer token", () =>
    Effect.gen(function* () {
      const host = yield* fakeHttp(respond);
      const client = yield* ReintersectAppClient.make(pushApp, {
        token: Redacted.make(INTERACTION_TOKEN),
        baseUrl: BASE_URL,
      }).pipe(Effect.provideService(HttpClient.HttpClient, host.client));

      yield* client.blocks.update(Launch, "blk_1", { state: { status: "shipped" } });
      const [write] = yield* host.requests;

      expect(write && authorizationOf(write)).toBe(`Bearer ${INTERACTION_TOKEN}`);
    }),
  );
});
