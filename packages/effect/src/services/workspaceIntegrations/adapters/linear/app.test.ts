import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { afterEach, vi } from "vitest";
import {
  buildLinearAppAuthorizeUrl,
  createLinearComment,
  readLinearOrganization,
  readLinearTeams,
  updateLinearComment,
} from "#services/workspaceIntegrations/adapters/linear/app";
import {
  jsonResponse,
  type RecordedHttpRequest,
  recordingHttpClient,
} from "#testFixtures/httpClient";

const CONFIG = ConfigProvider.fromMap(
  new Map([
    ["LINEAR_CLIENT_ID", "linear-client"],
    ["LINEAR_CLIENT_SECRET", "linear-secret"],
  ]),
);

const withEnv = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(FetchHttpClient.layer), Effect.withConfigProvider(CONFIG));

const COMMENT = { id: "comment-1", url: "https://linear.app/reintersect/issue/ENG-1#comment-1" };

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

const TEAM = { id: "team-1", key: "ENG", name: "Engineering" };

describe("linear teams", () => {
  it.effect("reads the teams the token can see", () =>
    Effect.gen(function* () {
      const teams = yield* readLinearTeams("lin_app_token");

      expect(teams).toStrictEqual([{ ...TEAM, color: null, icon: null }]);
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent: [],
          reply: () => jsonResponse({ data: { teams: { nodes: [TEAM] } } }),
        }),
      ),
    ),
  );

  it.effect("refuses a partial answer that carries an error beside its teams", () =>
    Effect.gen(function* () {
      const { cause } = yield* Effect.flip(readLinearTeams("lin_app_token"));

      expect(cause._tag).toBe("IntegrationGraphqlRejectedCause");
      expect(cause).toMatchObject({ operation: "teams", messages: ["Access denied"] });
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent: [],
          reply: () =>
            jsonResponse({
              data: { teams: { nodes: [TEAM] } },
              errors: [{ message: "Access denied" }],
            }),
        }),
      ),
    ),
  );
});

describe("linear write back comments", () => {
  it.effect("creates a comment on the issue and returns its id and url", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const comment = yield* createLinearComment({
        accessToken: "lin_app_token",
        issueId: "issue-1",
        body: "**Reintersect context**",
      });

      expect(comment).toStrictEqual(COMMENT);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.url).toBe("https://api.linear.app/graphql");
      expect(sent[0]?.body).toStrictEqual({
        query: expect.stringContaining("commentCreate"),
        variables: { issueId: "issue-1", body: "**Reintersect context**" },
      });
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: () =>
            jsonResponse({ data: { commentCreate: { success: true, comment: COMMENT } } }),
        }),
      ),
    );
  });

  it.effect("fails with the GraphQL rejected cause when Linear answers 200 with errors", () =>
    Effect.gen(function* () {
      const { cause } = yield* Effect.flip(
        createLinearComment({
          accessToken: "lin_app_token",
          issueId: "issue-1",
          body: "**Reintersect context**",
        }),
      );

      expect(cause._tag).toBe("IntegrationGraphqlRejectedCause");
      expect(cause).toMatchObject({
        operation: "commentCreate",
        messages: ["Entity not found: Issue"],
      });
      expect(JSON.stringify(cause)).not.toContain("lin_app_token");
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent: [],
          reply: () =>
            jsonResponse({ data: null, errors: [{ message: "Entity not found: Issue" }] }),
        }),
      ),
    ),
  );

  it.effect("edits the existing comment in place through commentUpdate", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const comment = yield* updateLinearComment({
        accessToken: "lin_app_token",
        commentId: "comment-1",
        body: "**Reintersect context** (updated)",
      });

      expect(comment).toStrictEqual(COMMENT);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.url).toBe("https://api.linear.app/graphql");
      expect(sent[0]?.body).toStrictEqual({
        query: expect.stringContaining("commentUpdate"),
        variables: { id: "comment-1", body: "**Reintersect context** (updated)" },
      });
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: () =>
            jsonResponse({ data: { commentUpdate: { success: true, comment: COMMENT } } }),
        }),
      ),
    );
  });
});
