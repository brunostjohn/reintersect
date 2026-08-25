import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { afterEach, vi } from "vitest";
import {
  buildLinearAppAuthorizeUrl,
  readLinearOrganization,
} from "#services/workspaceIntegrations/adapters/linear/app";

const CONFIG = ConfigProvider.fromMap(
  new Map([
    ["LINEAR_CLIENT_ID", "linear-client"],
    ["LINEAR_CLIENT_SECRET", "linear-secret"],
  ]),
);

const withEnv = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(FetchHttpClient.layer), Effect.withConfigProvider(CONFIG));

describe("workspace linear app flow", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("authorizes as the application actor with forced consent", () =>
    withEnv(
      Effect.gen(function* () {
        const url = yield* buildLinearAppAuthorizeUrl({
          state: "state-value",
          redirectUri: "https://api.reintersect.test/integrations/linear/callback",
        });

        expect(url.origin + url.pathname).toBe("https://linear.app/oauth/authorize");
        expect(url.searchParams.get("actor")).toBe("app");
        expect(url.searchParams.get("prompt")).toBe("consent");
        expect(url.searchParams.get("scope")).toBe("read,write,issues:create,comments:create");
        expect(url.searchParams.get("client_id")).toBe("linear-client");
        expect(url.toString()).not.toContain("linear-secret");
      }),
    ),
  );

  it.effect("maps the Linear organization onto the workspace identity columns", () =>
    withEnv(
      Effect.gen(function* () {
        vi.spyOn(globalThis, "fetch").mockResolvedValue(
          new Response(
            JSON.stringify({ data: { organization: { id: "lin_org", name: "Reintersect" } } }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        );

        const identity = yield* readLinearOrganization("lin_app_token");

        expect(identity).toStrictEqual({
          accountExternalId: "lin_org",
          accountLabel: "Reintersect",
        });
      }),
    ),
  );
});
