import { UrlParams } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Fiber, Redacted, TestClock } from "effect";
import {
  getGithubPullRequestText,
  getGithubRateLimit,
  listGithubIssueCommentAuthors,
  listGithubReviewAuthors,
  listGithubReviewCommentAuthors,
} from "#services/workspaceIntegrations/adapters/github/commentAuthors";
import {
  jsonResponse,
  type RecordedHttpRequest,
  recordingHttpClient,
} from "#testFixtures/httpClient";

const INSTALLATION_TOKEN = Redacted.make("ghs_installation_token");

const LISTING = {
  installationToken: INSTALLATION_TOKEN,
  fullName: "reintersect/reintersect",
  number: 12,
  maxPages: 3,
  reserve: 1000,
};

const GRAPHITE_COMMENT = {
  id: 101,
  body: "This stack of pull requests is managed by Graphite.",
  user: { login: "brunostjohn", type: "User" },
  performed_via_github_app: { slug: "graphite-app", name: "Graphite" },
};

const listingResponse = (body: unknown, remaining = "4000") =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json", "x-ratelimit-remaining": remaining },
  });

const rateLimitedResponse = (headers: Record<string, string>) =>
  new Response(JSON.stringify({ message: "You have exceeded a secondary rate limit." }), {
    status: 403,
    headers: { "content-type": "application/json", ...headers },
  });

const fullPage = (offset: number) =>
  Array.makeBy(100, (index) => ({ id: offset + index, user: { login: "fabia", type: "User" } }));

const query = (request: RecordedHttpRequest | undefined) =>
  UrlParams.toString(request?.urlParams ?? UrlParams.empty);

const urls = (sent: ReadonlyArray<RecordedHttpRequest>) => sent.map(({ url }) => url);

describe("pull request author listings", () => {
  it.effect("lists the issue comments of a pull request with their authors and apps", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const listed = yield* listGithubIssueCommentAuthors(LISTING);

      expect(listed).toStrictEqual({
        items: [
          {
            id: 101,
            body: "This stack of pull requests is managed by Graphite.",
            user: { login: "brunostjohn", type: "User" },
            performed_via_github_app: { slug: "graphite-app", name: "Graphite" },
          },
        ],
        complete: true,
      });
      expect(urls(sent)).toStrictEqual([
        "https://api.github.com/repos/reintersect/reintersect/issues/12/comments",
      ]);
      expect(query(sent[0])).toBe("per_page=100&page=1");
      expect(sent[0]?.authorization).toBe("Bearer ghs_installation_token");
    }).pipe(
      Effect.provide(
        recordingHttpClient({ sent, reply: () => listingResponse([GRAPHITE_COMMENT]) }),
      ),
    );
  });

  it.effect("reads the review comment and review listings of the pull request", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const reviewComments = yield* listGithubReviewCommentAuthors(LISTING);
      const reviews = yield* listGithubReviewAuthors(LISTING);

      expect(reviewComments.items).toStrictEqual([
        { id: 7, user: { login: "sentry[bot]", type: "Bot" } },
      ]);
      expect(reviews.complete).toBe(true);
      expect(urls(sent)).toStrictEqual([
        "https://api.github.com/repos/reintersect/reintersect/pulls/12/comments",
        "https://api.github.com/repos/reintersect/reintersect/pulls/12/reviews",
      ]);
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: () => listingResponse([{ id: 7, user: { login: "sentry[bot]", type: "Bot" } }]),
        }),
      ),
    );
  });

  it.effect(
    "follows full pages and stops at the page bound, marking the listing incomplete",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        const listed = yield* listGithubIssueCommentAuthors(LISTING);

        expect(listed.items).toHaveLength(300);
        expect(listed.complete).toBe(false);
        expect(Array.map(sent, query)).toStrictEqual([
          "per_page=100&page=1",
          "per_page=100&page=2",
          "per_page=100&page=3",
        ]);
      }).pipe(
        Effect.provide(
          recordingHttpClient({
            sent,
            reply: (_request, attempt) => listingResponse(fullPage(attempt * 100)),
          }),
        ),
      );
    },
  );

  it.effect("stops at a short page and calls the listing complete", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const listed = yield* listGithubReviewAuthors(LISTING);

      expect(listed.items).toHaveLength(101);
      expect(listed.complete).toBe(true);
      expect(sent).toHaveLength(2);
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: (_request, attempt) =>
            listingResponse(attempt === 0 ? fullPage(0) : [{ id: 900, user: null }]),
        }),
      ),
    );
  });

  it.effect(
    "fails with the budget reserved once the remaining budget drops under the reserve",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        const error = yield* listGithubIssueCommentAuthors(LISTING).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: "GithubBudgetReservedError", remaining: 999 });
        expect(sent).toHaveLength(2);
      }).pipe(
        Effect.provide(
          recordingHttpClient({
            sent,
            reply: (_request, attempt) =>
              listingResponse(fullPage(attempt * 100), attempt === 0 ? "1400" : "999"),
          }),
        ),
      );
    },
  );

  it.effect("fails a missing pull request without the token in the error", () =>
    Effect.gen(function* () {
      const error = yield* listGithubIssueCommentAuthors(LISTING).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "IntegrationAdapterError",
        cause: { _tag: "IntegrationFailedToExecuteRequestCause", status: 404 },
      });
      expect(JSON.stringify(error)).not.toContain("ghs_installation_token");
    }).pipe(
      Effect.provide(
        recordingHttpClient({ sent: [], reply: () => jsonResponse({ message: "Not Found" }, 404) }),
      ),
    ),
  );

  it.effect("fails a forbidden listing without retrying it", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const error = yield* listGithubReviewAuthors(LISTING).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "IntegrationAdapterError",
        cause: { _tag: "IntegrationFailedToExecuteRequestCause", status: 403 },
      });
      expect(sent).toHaveLength(1);
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: () => jsonResponse({ message: "Resource not accessible by integration" }, 403),
        }),
      ),
    );
  });

  it.effect("retries a rate limited page until GitHub answers", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(listGithubIssueCommentAuthors(LISTING));
      yield* TestClock.adjust("1 minute");
      const listed = yield* Fiber.join(fiber);

      expect(listed.items).toHaveLength(1);
      expect(sent).toHaveLength(3);
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: (_request, attempt) => {
            if (attempt === 0) return jsonResponse({ message: "Too many requests" }, 429);
            if (attempt === 1) return rateLimitedResponse({ "retry-after": "1" });

            return listingResponse([GRAPHITE_COMMENT]);
          },
        }),
      ),
    );
  });

  it.effect("gives up with a rate limit error after its bounded retries", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(listGithubIssueCommentAuthors(LISTING).pipe(Effect.flip));
      yield* TestClock.adjust("10 minutes");
      const error = yield* Fiber.join(fiber);

      expect(error).toMatchObject({ _tag: "GithubRateLimitedError", status: 403 });
      expect(sent).toHaveLength(5);
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: () => rateLimitedResponse({ "x-ratelimit-remaining": "0" }),
        }),
      ),
    );
  });
});

describe("getGithubRateLimit", () => {
  it.effect("reads the installation's core budget", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const budget = yield* getGithubRateLimit({ installationToken: INSTALLATION_TOKEN });

      expect(budget).toStrictEqual({ limit: 5000, remaining: 4321 });
      expect(urls(sent)).toStrictEqual(["https://api.github.com/rate_limit"]);
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: () =>
            jsonResponse({
              resources: { core: { limit: 5000, remaining: 4321, reset: 1, used: 679 } },
              rate: { limit: 5000, remaining: 4321, reset: 1, used: 679 },
            }),
        }),
      ),
    );
  });
});

describe("getGithubPullRequestText", () => {
  it.effect("reads the pull request's current title and body", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const text = yield* getGithubPullRequestText({
        installationToken: INSTALLATION_TOKEN,
        fullName: "reintersect/reintersect",
        number: 12,
      });

      expect(text).toStrictEqual({ title: "Cap the memory window", body: null });
      expect(urls(sent)).toStrictEqual([
        "https://api.github.com/repos/reintersect/reintersect/pulls/12",
      ]);
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: () => jsonResponse({ number: 12, title: "Cap the memory window", body: null }),
        }),
      ),
    );
  });

  it.effect("reads the login and account type of the pull request's author", () =>
    Effect.gen(function* () {
      const text = yield* getGithubPullRequestText({
        installationToken: INSTALLATION_TOKEN,
        fullName: "reintersect/reintersect",
        number: 2445,
      });

      expect(text).toStrictEqual({
        title: "Show compaction while it runs",
        body: "Keeps the step visible.",
        user: { login: "reintersect[bot]", type: "Bot" },
      });
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent: [],
          reply: () =>
            jsonResponse({
              number: 2445,
              title: "Show compaction while it runs",
              body: "Keeps the step visible.",
              user: { id: 1, login: "reintersect[bot]", type: "Bot" },
            }),
        }),
      ),
    ),
  );

  it.effect("reads a pull request whose author GitHub no longer returns", () =>
    Effect.gen(function* () {
      const text = yield* getGithubPullRequestText({
        installationToken: INSTALLATION_TOKEN,
        fullName: "reintersect/reintersect",
        number: 12,
      });

      expect(text).toStrictEqual({ title: "Cap the memory window", body: null, user: null });
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent: [],
          reply: () => jsonResponse({ title: "Cap the memory window", body: null, user: null }),
        }),
      ),
    ),
  );
});
