import type { ConnectorMemoryEvent } from "@reintersect/effect/schema";
import { UrlParams } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  jsonResponse,
  type RecordedHttpRequest,
  recordingHttpClient,
} from "@reintersect/effect/test";
import { Array, Duration, Effect, Fiber, Layer, Option, TestClock } from "effect";
import { withGithubReviewComments } from "#memory/githubReviewComments";
import { GithubCoding } from "#services/githubCoding";
import { githubPullRequestEvent, linearIssueEvent } from "#testFixtures/connectorEvents";

const ORGANIZATION_ID = "org-github-reviews";
const INSTALLATION_TOKEN = "ghs_installation_token";
const COMMENTS_URL =
  "https://api.github.com/repos/reintersect/reintersect/pulls/12/reviews/77/comments";

const CREDENTIAL = Option.some({
  accessToken: INSTALLATION_TOKEN,
  expiresAt: new Date("2026-09-17T00:00:00Z"),
});

const reviewEvent: ConnectorMemoryEvent = {
  ...githubPullRequestEvent,
  eventId: "review:77",
  action: "review_submitted",
  comments: [
    {
      author: { login: "fabia" },
      body: "Two notes inline.",
      createdAt: "2026-09-17T09:30:00Z",
      id: "77",
    },
  ],
};

const inlineComment = (overrides: Record<string, unknown>) => ({
  id: 901,
  body: "Guard the empty window here.",
  path: "apps/background-jobs/src/memory/connectorSource.ts",
  line: 42,
  created_at: "2026-09-17T09:29:00Z",
  user: { login: "fabia", type: "User" },
  ...overrides,
});

interface ReviewLayerOptions {
  readonly credential?: typeof CREDENTIAL;
  readonly credentialRequests: Array<ReadonlyArray<string>>;
  readonly reply: () => Response;
  readonly sent: Array<RecordedHttpRequest>;
}

const reviewLayer = ({
  credential = CREDENTIAL,
  credentialRequests,
  reply,
  sent,
}: ReviewLayerOptions) =>
  Layer.mergeAll(
    recordingHttpClient({ sent, reply }),
    Layer.succeed(GithubCoding, {
      sandboxCredential: ({ repositoryIds }: { readonly repositoryIds: ReadonlyArray<string> }) => {
        credentialRequests.push(repositoryIds);

        return Effect.succeed(credential);
      },
    } as never),
  );

const page = (request: RecordedHttpRequest | undefined) =>
  UrlParams.toString(request?.urlParams ?? UrlParams.empty);

describe("withGithubReviewComments", () => {
  it.effect("appends the review's inline comments under their file and line", () => {
    const sent: Array<RecordedHttpRequest> = [];
    const credentialRequests: Array<ReadonlyArray<string>> = [];

    return Effect.gen(function* () {
      const enriched = yield* withGithubReviewComments({
        event: reviewEvent,
        organizationId: ORGANIZATION_ID,
      });

      expect(enriched.comments).toStrictEqual([
        ...reviewEvent.comments,
        {
          author: { login: "fabia" },
          body: "On apps/background-jobs/src/memory/connectorSource.ts line 42:\nGuard the empty window here.",
          createdAt: "2026-09-17T09:29:00Z",
          id: "901",
        },
        {
          author: { login: "sentry[bot]" },
          body: "On apps/background-jobs/src/memory/connectorSource.ts:\nThis file has no test.",
          createdAt: "2026-09-17T09:29:30Z",
          id: "902",
          bot: true,
          botName: "sentry[bot]",
        },
      ]);
      expect(Array.map(sent, ({ url }) => url)).toStrictEqual([COMMENTS_URL]);
      expect(page(sent[0])).toBe("per_page=100&page=1");
      expect(sent[0]?.authorization).toBe(`Bearer ${INSTALLATION_TOKEN}`);
      expect(credentialRequests).toStrictEqual([["123456789"]]);
    }).pipe(
      Effect.provide(
        reviewLayer({
          credentialRequests,
          sent,
          reply: () =>
            jsonResponse([
              inlineComment({}),
              inlineComment({
                id: 902,
                body: "This file has no test.",
                line: null,
                created_at: "2026-09-17T09:29:30Z",
                user: { login: "sentry[bot]", type: "Bot" },
              }),
              inlineComment({ id: 903, body: "   " }),
            ]),
        }),
      ),
    );
  });

  it.effect("reads at most three pages of inline comments", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const enriched = yield* withGithubReviewComments({
        event: reviewEvent,
        organizationId: ORGANIZATION_ID,
      });

      expect(enriched.comments).toHaveLength(301);
      expect(Array.map(sent, page)).toStrictEqual([
        "per_page=100&page=1",
        "per_page=100&page=2",
        "per_page=100&page=3",
      ]);
    }).pipe(
      Effect.provide(
        reviewLayer({
          credentialRequests: [],
          sent,
          reply: () => jsonResponse(Array.makeBy(100, (index) => inlineComment({ id: index + 1 }))),
        }),
      ),
    );
  });

  it.effect("passes every other event through untouched", () => {
    const sent: Array<RecordedHttpRequest> = [];
    const credentialRequests: Array<ReadonlyArray<string>> = [];
    const commented: ConnectorMemoryEvent = {
      ...reviewEvent,
      eventId: "comment:555",
      action: "commented",
    };

    const events = [githubPullRequestEvent, commented, linearIssueEvent];

    return Effect.gen(function* () {
      const passed = yield* Effect.forEach(events, (event) =>
        withGithubReviewComments({ event, organizationId: ORGANIZATION_ID }),
      );

      expect(passed).toStrictEqual(events);
      expect(sent).toStrictEqual([]);
      expect(credentialRequests).toStrictEqual([]);
    }).pipe(
      Effect.provide(
        reviewLayer({ credentialRequests, sent, reply: () => jsonResponse([inlineComment({})]) }),
      ),
    );
  });

  it.effect("keeps the review as it arrived when no GitHub credential is available", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const enriched = yield* withGithubReviewComments({
        event: reviewEvent,
        organizationId: ORGANIZATION_ID,
      });

      expect(enriched).toBe(reviewEvent);
      expect(sent).toStrictEqual([]);
    }).pipe(
      Effect.provide(
        reviewLayer({
          credential: Option.none(),
          credentialRequests: [],
          sent,
          reply: () => jsonResponse([inlineComment({})]),
        }),
      ),
    );
  });

  it.effect("keeps the review as it arrived when GitHub refuses the read", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const enriched = yield* withGithubReviewComments({
        event: reviewEvent,
        organizationId: ORGANIZATION_ID,
      });

      expect(enriched).toBe(reviewEvent);
      expect(sent).toHaveLength(1);
    }).pipe(
      Effect.provide(
        reviewLayer({
          credentialRequests: [],
          sent,
          reply: () => jsonResponse({ message: "Forbidden" }, 403),
        }),
      ),
    );
  });

  it.effect("retries a GitHub server error before keeping the review as it arrived", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        withGithubReviewComments({ event: reviewEvent, organizationId: ORGANIZATION_ID }),
      );
      const settled = yield* Effect.repeat(
        TestClock.adjust(Duration.seconds(1)).pipe(Effect.zipRight(Fiber.poll(fiber))),
        { until: (polled) => Option.isSome(polled) },
      );

      expect(Option.isSome(settled)).toBe(true);
      expect(yield* Fiber.join(fiber)).toBe(reviewEvent);
      expect(sent).toHaveLength(4);
    }).pipe(
      Effect.provide(
        reviewLayer({
          credentialRequests: [],
          sent,
          reply: () => jsonResponse({ message: "Server Error" }, 500),
        }),
      ),
    );
  });
});
