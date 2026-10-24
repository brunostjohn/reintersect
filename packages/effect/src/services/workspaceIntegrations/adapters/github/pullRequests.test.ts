import { UrlParams } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Redacted } from "effect";
import {
  listMergedPullRequestsSince,
  listPullRequestReviewComments,
  listPullRequestReviews,
} from "#services/workspaceIntegrations/adapters/github/pullRequests";
import {
  jsonResponse,
  type RecordedHttpRequest,
  recordingHttpClient,
} from "#testFixtures/httpClient";

const INSTALLATION_TOKEN = Redacted.make("ghs_installation_token");

const SINCE = new Date("2026-06-19T00:00:00.000Z");

const pullRequest = (overrides: Record<string, unknown>) => ({
  number: 12,
  title: "Add connector memories",
  body: "Reads pull requests into memory.",
  html_url: "https://github.com/reintersect/reintersect/pull/12",
  created_at: "2026-09-15T10:00:00Z",
  updated_at: "2026-09-17T10:00:00Z",
  merged_at: "2026-09-17T09:00:00Z",
  user: { login: "brunostjohn" },
  base: { repo: { full_name: "reintersect/reintersect" } },
  ...overrides,
});

const query = (request: RecordedHttpRequest | undefined) =>
  UrlParams.toString(request?.urlParams ?? UrlParams.empty);

const fullPage = (updatedAt: string) =>
  Array.makeBy(50, (index) =>
    pullRequest({
      number: index + 1,
      updated_at: updatedAt,
      merged_at: updatedAt,
      html_url: `https://github.com/reintersect/reintersect/pull/${index + 1}`,
    }),
  );

describe("listMergedPullRequestsSince", () => {
  it.effect("keeps the pull requests merged inside the window and drops the rest", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const result = yield* listMergedPullRequestsSince({
        installationToken: INSTALLATION_TOKEN,
        fullName: "reintersect/reintersect",
        since: SINCE,
        page: 1,
      });

      expect(Array.map(result.pullRequests, ({ number }) => number)).toStrictEqual([12]);
      expect(result.exhausted).toBe(true);
      expect(sent[0]?.url).toBe("https://api.github.com/repos/reintersect/reintersect/pulls");
      expect(query(sent[0])).toBe("state=closed&sort=updated&direction=desc&per_page=50&page=1");
      expect(sent[0]?.authorization).toBe("Bearer ghs_installation_token");
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: () =>
            jsonResponse([
              pullRequest({}),
              pullRequest({ number: 9, merged_at: null }),
              pullRequest({
                number: 4,
                updated_at: "2026-01-05T10:00:00Z",
                merged_at: "2026-01-05T10:00:00Z",
              }),
            ]),
        }),
      ),
    );
  });

  it.effect("leaves a full page of recent updates unexhausted", () =>
    Effect.gen(function* () {
      const result = yield* listMergedPullRequestsSince({
        installationToken: INSTALLATION_TOKEN,
        fullName: "reintersect/reintersect",
        since: SINCE,
        page: 2,
      });

      expect(result.pullRequests).toHaveLength(50);
      expect(result.exhausted).toBe(false);
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent: [],
          reply: () => jsonResponse(fullPage("2026-09-17T10:00:00Z")),
        }),
      ),
    ),
  );

  it.effect("exhausts the page once its newest update predates the window", () =>
    Effect.gen(function* () {
      const result = yield* listMergedPullRequestsSince({
        installationToken: INSTALLATION_TOKEN,
        fullName: "reintersect/reintersect",
        since: SINCE,
        page: 3,
      });

      expect(result.pullRequests).toStrictEqual([]);
      expect(result.exhausted).toBe(true);
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent: [],
          reply: () => jsonResponse(fullPage("2026-01-05T10:00:00Z")),
        }),
      ),
    ),
  );

  it.effect("fails without echoing the installation token", () =>
    Effect.gen(function* () {
      const error = yield* listMergedPullRequestsSince({
        installationToken: INSTALLATION_TOKEN,
        fullName: "reintersect/reintersect",
        since: SINCE,
        page: 1,
      }).pipe(Effect.flip);

      expect(error.cause._tag).toBe("IntegrationFailedToExecuteRequestCause");
      expect(JSON.stringify(error)).not.toContain("ghs_installation_token");
    }).pipe(
      Effect.provide(
        recordingHttpClient({ sent: [], reply: () => jsonResponse({ message: "Not Found" }, 404) }),
      ),
    ),
  );
});

describe("listPullRequestReviews", () => {
  it.effect("reads the reviews of one pull request", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const reviews = yield* listPullRequestReviews({
        installationToken: INSTALLATION_TOKEN,
        fullName: "reintersect/reintersect",
        number: 12,
      });

      expect(reviews).toStrictEqual([
        {
          id: 77,
          body: "Ship it once the flag is on.",
          state: "APPROVED",
          submitted_at: "2026-09-17T09:30:00Z",
          user: { login: "fabia" },
        },
      ]);
      expect(sent[0]?.url).toBe(
        "https://api.github.com/repos/reintersect/reintersect/pulls/12/reviews",
      );
      expect(query(sent[0])).toBe("per_page=100");
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: () =>
            jsonResponse([
              {
                id: 77,
                body: "Ship it once the flag is on.",
                state: "APPROVED",
                submitted_at: "2026-09-17T09:30:00Z",
                user: { login: "fabia" },
              },
            ]),
        }),
      ),
    );
  });
});

const reviewComment = (overrides: Record<string, unknown>) => ({
  id: 901,
  body: "Guard the empty window here.",
  path: "apps/background-jobs/src/memory/connectorSource.ts",
  line: 42,
  created_at: "2026-09-17T09:31:00Z",
  user: { login: "fabia", type: "User" },
  pull_request_review_id: 77,
  ...overrides,
});

describe("listPullRequestReviewComments", () => {
  it.effect("reads one page of the inline comments of one review", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const result = yield* listPullRequestReviewComments({
        installationToken: INSTALLATION_TOKEN,
        fullName: "reintersect/reintersect",
        number: 12,
        reviewId: 77,
        page: 1,
      });

      expect(result.comments).toStrictEqual([
        {
          id: 901,
          body: "Guard the empty window here.",
          path: "apps/background-jobs/src/memory/connectorSource.ts",
          line: 42,
          created_at: "2026-09-17T09:31:00Z",
          user: { login: "fabia", type: "User" },
        },
        {
          id: 902,
          body: "Rename this file.",
          path: "apps/background-jobs/src/memory/connectorSource.ts",
          line: null,
          created_at: "2026-09-17T09:32:00Z",
          user: { login: "fabia", type: "User" },
        },
      ]);
      expect(result.exhausted).toBe(true);
      expect(sent[0]?.method).toBe("GET");
      expect(sent[0]?.url).toBe(
        "https://api.github.com/repos/reintersect/reintersect/pulls/12/reviews/77/comments",
      );
      expect(query(sent[0])).toBe("per_page=100&page=1");
      expect(sent[0]?.authorization).toBe("Bearer ghs_installation_token");
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: () =>
            jsonResponse([
              reviewComment({}),
              reviewComment({
                id: 902,
                body: "Rename this file.",
                line: null,
                created_at: "2026-09-17T09:32:00Z",
              }),
            ]),
        }),
      ),
    );
  });

  it.effect("leaves a full page unexhausted", () =>
    Effect.gen(function* () {
      const result = yield* listPullRequestReviewComments({
        installationToken: INSTALLATION_TOKEN,
        fullName: "reintersect/reintersect",
        number: 12,
        reviewId: 77,
        page: 2,
      });

      expect(result.comments).toHaveLength(100);
      expect(result.exhausted).toBe(false);
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent: [],
          reply: () => jsonResponse(Array.makeBy(100, (index) => reviewComment({ id: index + 1 }))),
        }),
      ),
    ),
  );

  it.effect("fails without echoing the installation token", () =>
    Effect.gen(function* () {
      const error = yield* listPullRequestReviewComments({
        installationToken: INSTALLATION_TOKEN,
        fullName: "reintersect/reintersect",
        number: 12,
        reviewId: 77,
        page: 1,
      }).pipe(Effect.flip);

      expect(error.cause._tag).toBe("IntegrationFailedToExecuteRequestCause");
      expect(JSON.stringify(error)).not.toContain("ghs_installation_token");
    }).pipe(
      Effect.provide(
        recordingHttpClient({ sent: [], reply: () => jsonResponse({ message: "Not Found" }, 404) }),
      ),
    ),
  );
});
