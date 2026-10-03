import { HttpApiBuilder, HttpServer, HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { SlackApiError, SlackPlatformCause } from "@reintersect/effect/errors";
import {
  AgentEnvironmentEncryption,
  RedisClientService,
  SLACK_IMPORT_REQUIRED_USER_SCOPES,
  Slack,
} from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Layer, Option, Redacted } from "effect";
import { SlackImportApiLive } from "#routes/slackImportCallback";
import { putSlackOAuthState, takeSlackOAuthHandoff } from "#slackImport/oauthSession";

interface GrantOverrides {
  readonly scopes?: ReadonlyArray<string>;
  readonly isEnterpriseInstall?: boolean;
  readonly failExchange?: boolean;
}

interface SlackCalls {
  readonly exchanged: Array<string>;
  readonly revoked: Array<string>;
}

const makeMemoryRedis = () => {
  const values = new Map<string, string>();

  return Layer.succeed(RedisClientService, {
    get: (key: string) => Effect.sync(() => values.get(key) ?? null),
    set: (key: string, value: string | object) =>
      Effect.sync(() => {
        values.set(key, typeof value === "string" ? value : JSON.stringify(value));
        return true as const;
      }),
    delete: (key: string) => Effect.sync(() => (values.delete(key) ? 1 : 0)),
  } as unknown as RedisClientService);
};

const makeSlack = (calls: SlackCalls, overrides: GrantOverrides) =>
  Layer.succeed(Slack, {
    exchangeCode: ({ code }: { code: string }) => {
      calls.exchanged.push(code);

      return overrides.failExchange
        ? Effect.fail(
            new SlackApiError({
              operation: "oauthAccess",
              cause: new SlackPlatformCause({ code: "invalid_code" }),
            }),
          )
        : Effect.succeed({
            slackUserId: "U1",
            accessToken: Redacted.make("xoxp-secret"),
            scopes: overrides.scopes ?? [...SLACK_IMPORT_REQUIRED_USER_SCOPES],
            teamId: "T1",
            teamName: "Acme",
            isEnterpriseInstall: overrides.isEnterpriseInstall ?? false,
          });
    },
    revokeToken: (token: Redacted.Redacted<string>) =>
      Effect.sync(() => {
        calls.revoked.push(Redacted.value(token));
      }),
  } as unknown as Slack);

const EncryptionFake = Layer.succeed(AgentEnvironmentEncryption, {
  encryptSlackImportToken: ({ importId }: { importId: string }) =>
    Effect.succeed(`sealed:${importId}`),
} as unknown as AgentEnvironmentEncryption);

const harness = (overrides: GrantOverrides = {}) => {
  const calls: SlackCalls = { exchanged: [], revoked: [] };

  const layer = SlackImportApiLive.pipe(
    Layer.provideMerge(HttpApiBuilder.Router.Live),
    Layer.provideMerge(
      Layer.mergeAll(makeMemoryRedis(), makeSlack(calls, overrides), EncryptionFake),
    ),
    Layer.provideMerge(AnalyticsTestLayer),
    Layer.provideMerge(HttpServer.layerContext),
  );

  return { calls, layer };
};

const STATE = {
  importId: "import_1",
  memberId: "member_1",
  orgId: "org_1",
  userId: "user_1",
  returnTo: null,
};

const callback = Effect.fn("slackImportCallback.test.request")(function* (query: string) {
  const router = yield* HttpApiBuilder.Router.router;

  const response = yield* router.pipe(
    Effect.provideService(
      HttpServerRequest.HttpServerRequest,
      HttpServerRequest.fromWeb(
        new Request(`http://localhost/slack-import/oauth/callback?${query}`),
      ),
    ),
    Effect.scoped,
  );

  return { status: response.status, location: new URL(response.headers.location ?? "") };
});

const failures = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
  Effect.map((events) => events.filter(({ event }) => event === "slack_import_failed")),
);

describe("GET /slack-import/oauth/callback", () => {
  it.effect("hands a sealed token to the dashboard through a single-use nonce", () => {
    const { calls, layer } = harness();

    return Effect.gen(function* () {
      const state = yield* putSlackOAuthState({
        ...STATE,
        returnTo: new URL("/settings/workspace?tab=import", appUrl).toString(),
      });

      const { status, location } = yield* callback(`code=abc&state=${state}`);

      expect(status).toBe(302);
      expect(location.pathname).toBe("/settings/workspace");
      expect(location.searchParams.get("tab")).toBe("import");
      expect(location.toString()).not.toContain("xoxp-secret");
      expect(calls.exchanged).toStrictEqual(["abc"]);
      expect(calls.revoked).toStrictEqual([]);

      const handoff = yield* takeSlackOAuthHandoff(location.searchParams.get("slackHandoff") ?? "");

      expect(handoff).toStrictEqual(
        Option.some({
          importId: "import_1",
          memberId: "member_1",
          orgId: "org_1",
          tokenEnvelope: "sealed:import_1",
          slackUserId: "U1",
          scopes: [...SLACK_IMPORT_REQUIRED_USER_SCOPES],
          team: { id: "T1", name: "Acme" },
        }),
      );

      const replay = yield* callback(`code=abc&state=${state}`);

      expect(replay.location.pathname).toBe("/onboarding/slack");
      expect(replay.location.searchParams.get("slackImport")).toBe("expired");
      expect(calls.exchanged).toStrictEqual(["abc"]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("returns a denied user to the wizard and records the refusal", () => {
    const { calls, layer } = harness();

    return Effect.gen(function* () {
      const state = yield* putSlackOAuthState(STATE);

      const { location } = yield* callback(`error=access_denied&state=${state}`);

      expect(location.pathname).toBe("/onboarding/slack");
      expect(location.searchParams.get("slackImport")).toBe("denied");
      expect(calls.exchanged).toStrictEqual([]);

      const captured = yield* failures;

      expect(captured).toHaveLength(1);
      expect(captured[0]?.distinctId).toBe("user_1");
      expect(captured[0]?.properties).toMatchObject({
        import_id: "import_1",
        stage: "oauth",
        reason: "slack_access_denied",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("revokes and rejects an Enterprise Grid install", () => {
    const { calls, layer } = harness({ isEnterpriseInstall: true });

    return Effect.gen(function* () {
      const state = yield* putSlackOAuthState(STATE);

      const { location } = yield* callback(`code=abc&state=${state}`);

      expect(location.searchParams.get("slackImport")).toBe("enterprise_unsupported");
      expect(location.searchParams.has("slackHandoff")).toBe(false);
      expect(calls.revoked).toStrictEqual(["xoxp-secret"]);
      expect((yield* failures)[0]?.properties).toMatchObject({
        reason: "slack_enterprise_unsupported",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("revokes and rejects a grant that is missing a scope", () => {
    const { calls, layer } = harness({ scopes: ["channels:read"] });

    return Effect.gen(function* () {
      const state = yield* putSlackOAuthState(STATE);

      const { location } = yield* callback(`code=abc&state=${state}`);

      expect(location.searchParams.get("slackImport")).toBe("scope_missing");
      expect(calls.revoked).toStrictEqual(["xoxp-secret"]);
      expect((yield* failures)[0]?.properties).toMatchObject({ reason: "slack_scope_missing" });
    }).pipe(Effect.provide(layer));
  });

  it.effect("revokes and rejects a grant that is missing only the search scope", () => {
    const { calls, layer } = harness({
      scopes: SLACK_IMPORT_REQUIRED_USER_SCOPES.filter((scope) => scope !== "search:read"),
    });

    return Effect.gen(function* () {
      const state = yield* putSlackOAuthState(STATE);

      const { location } = yield* callback(`code=abc&state=${state}`);

      expect(location.searchParams.get("slackImport")).toBe("scope_missing");
      expect(location.searchParams.has("slackHandoff")).toBe(false);
      expect(calls.revoked).toStrictEqual(["xoxp-secret"]);
      expect((yield* failures)[0]?.properties).toMatchObject({ reason: "slack_scope_missing" });
    }).pipe(Effect.provide(layer));
  });

  it.effect("reports a failed code exchange as Slack being unavailable", () => {
    const { layer } = harness({ failExchange: true });

    return Effect.gen(function* () {
      const state = yield* putSlackOAuthState(STATE);

      const { location } = yield* callback(`code=abc&state=${state}`);

      expect(location.searchParams.get("slackImport")).toBe("failed");
      expect((yield* failures)[0]?.properties).toMatchObject({ reason: "slack_unavailable" });
    }).pipe(Effect.provide(layer));
  });

  it.effect("sends an unknown state to the default landing without touching Slack", () => {
    const { calls, layer } = harness();

    return Effect.gen(function* () {
      const { status, location } = yield* callback("code=abc&state=forged");

      expect(status).toBe(302);
      expect(location.pathname).toBe("/onboarding/slack");
      expect(location.searchParams.get("slackImport")).toBe("expired");
      expect(calls.exchanged).toStrictEqual([]);
      expect(yield* failures).toStrictEqual([]);
    }).pipe(Effect.provide(layer));
  });
});
