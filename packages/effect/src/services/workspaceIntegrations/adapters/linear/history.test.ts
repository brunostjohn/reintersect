import { describe, expect, it } from "@effect/vitest";
import { Effect, Redacted } from "effect";
import { listLinearTeamIssuesSince } from "#services/workspaceIntegrations/adapters/linear/history";
import {
  jsonResponse,
  type RecordedHttpRequest,
  recordingHttpClient,
} from "#testFixtures/httpClient";

const ACCESS_TOKEN = Redacted.make("lin_app_token");

const SINCE = new Date("2026-06-19T00:00:00.000Z");

const issueNode = {
  id: "issue_1",
  identifier: "ABC-123",
  title: "Connector memories",
  description: "Read Linear issues into memory.",
  url: "https://linear.app/reintersect/issue/ABC-123",
  createdAt: "2026-09-16T10:00:00.000Z",
  updatedAt: "2026-09-17T10:00:00.000Z",
  creator: { name: "Bruno St John", email: "bruno@reintersect.com" },
  team: { id: "team_1" },
  state: { name: "Done" },
  comments: { nodes: [] },
};

interface SentQuery {
  readonly query: string;
  readonly variables: Record<string, unknown>;
}

const page = (hasNextPage: boolean, endCursor: string | null) => ({
  data: { issues: { nodes: [issueNode], pageInfo: { hasNextPage, endCursor } } },
});

describe("listLinearTeamIssuesSince", () => {
  it.effect("sends the team and updated filter with the first page size", () => {
    const sent: Array<RecordedHttpRequest<SentQuery>> = [];

    return Effect.gen(function* () {
      const result = yield* listLinearTeamIssuesSince({
        accessToken: ACCESS_TOKEN,
        teamId: "team_1",
        since: SINCE,
      });

      expect(result.issues).toStrictEqual([issueNode]);
      expect(result.pageInfo).toStrictEqual({ hasNextPage: true, endCursor: "cursor-1" });
      expect(sent).toHaveLength(1);

      const [request] = sent;

      expect(request?.url).toBe("https://api.linear.app/graphql");
      expect(request?.body.variables).toStrictEqual({
        teamId: "team_1",
        since: "2026-06-19T00:00:00.000Z",
      });
      expect(request?.body.query).toContain("team: { id: { eq: $teamId } }");
      expect(request?.body.query).toContain("updatedAt: { gte: $since }");
      expect(request?.body.query).toContain("first: 50");
      expect(request?.body.query).toContain("comments(first: 50)");
      expect(request?.body.query).toContain("pageInfo { hasNextPage endCursor }");
    }).pipe(
      Effect.provide(
        recordingHttpClient({ sent, reply: () => jsonResponse(page(true, "cursor-1")) }),
      ),
    );
  });

  it.effect("passes the cursor of the previous page through the after variable", () => {
    const sent: Array<RecordedHttpRequest<SentQuery>> = [];

    return Effect.gen(function* () {
      const result = yield* listLinearTeamIssuesSince({
        accessToken: ACCESS_TOKEN,
        teamId: "team_1",
        since: SINCE,
        after: "cursor-1",
      });

      expect(result.pageInfo).toStrictEqual({ hasNextPage: false, endCursor: null });
      expect(sent[0]?.body.variables).toStrictEqual({
        teamId: "team_1",
        since: "2026-06-19T00:00:00.000Z",
        after: "cursor-1",
      });
    }).pipe(
      Effect.provide(recordingHttpClient({ sent, reply: () => jsonResponse(page(false, null)) })),
    );
  });

  it.effect("fails with the GraphQL rejected cause and never echoes the access token", () =>
    Effect.gen(function* () {
      const error = yield* listLinearTeamIssuesSince({
        accessToken: ACCESS_TOKEN,
        teamId: "team_1",
        since: SINCE,
      }).pipe(Effect.flip);

      expect(error.cause._tag).toBe("IntegrationGraphqlRejectedCause");
      expect(error.cause).toMatchObject({
        operation: "issues",
        messages: ["Entity not found: Team"],
      });
      expect(JSON.stringify(error)).not.toContain("lin_app_token");
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent: [],
          reply: () =>
            jsonResponse({ data: null, errors: [{ message: "Entity not found: Team" }] }),
        }),
      ),
    ),
  );
});
