import { describe, expect, it } from "@effect/vitest";
import { sign } from "@octokit/webhooks-methods";
import { Effect, Exit, Option } from "effect";
import issueCommentCreated from "#appStreams/__fixtures__/github/issue_comment_created.json";
import issueCommentEdited from "#appStreams/__fixtures__/github/issue_comment_edited.json";
import issuesClosed from "#appStreams/__fixtures__/github/issues_closed.json";
import issuesOpened from "#appStreams/__fixtures__/github/issues_opened.json";
import issuesReopened from "#appStreams/__fixtures__/github/issues_reopened.json";
import ping from "#appStreams/__fixtures__/github/ping.json";
import pullRequestClosed from "#appStreams/__fixtures__/github/pull_request_closed.json";
import pullRequestMerged from "#appStreams/__fixtures__/github/pull_request_merged.json";
import pullRequestOpened from "#appStreams/__fixtures__/github/pull_request_opened.json";
import pullRequestReadyForReview from "#appStreams/__fixtures__/github/pull_request_ready_for_review.json";
import pullRequestReopened from "#appStreams/__fixtures__/github/pull_request_reopened.json";
import pullRequestReviewRequested from "#appStreams/__fixtures__/github/pull_request_review_requested.json";
import pullRequestReviewSubmitted from "#appStreams/__fixtures__/github/pull_request_review_submitted.json";
import pushDefaultBranch from "#appStreams/__fixtures__/github/push_default_branch.json";
import pushFeatureBranch from "#appStreams/__fixtures__/github/push_feature_branch.json";
import releasePublished from "#appStreams/__fixtures__/github/release_published.json";
import workflowRunCompleted from "#appStreams/__fixtures__/github/workflow_run_completed.json";
import { prepareStreamDocument } from "#appStreams/document";
import { AppStreamInvalidPayloadError, AppStreamInvalidSignatureError } from "#appStreams/errors";
import { AppStreamEventBody } from "#appStreams/types";
import { decodeGithubStreamEvent, GithubStreamOutcome, verifyGithubSignature } from "./github";

const DELIVERY = "72d3162e-cc78-11e3-81ab-4c9367dc0958";
const PR_THREAD = "acme/api#42";
const PR_TITLE = "#42 Add rate limiting to the ingest route";
const ISSUE_THREAD = "acme/api#17";
const ISSUE_TITLE = "#17 Webhook retries flood the feed";

const decode = (event: string, json: unknown) =>
  decodeGithubStreamEvent({ event, delivery: Option.some(DELIVERY), json });

const rendered = (event: string, json: unknown) =>
  decode(event, json).pipe(
    Effect.map((outcome) =>
      outcome._tag === "Event"
        ? {
            threadKey: outcome.event.threadKey,
            title: outcome.event.title,
            body: outcome.event.body,
          }
        : outcome,
    ),
  );

const expected = (threadKey: string, title: string, markdown: string) => ({
  threadKey: Option.some(threadKey),
  title: Option.some(title),
  body: AppStreamEventBody.Markdown({ markdown }),
});

type RenderCase = readonly [string, string, unknown, ReturnType<typeof expected>];

type IgnoredCase = readonly [string, unknown, string];

describe("decodeGithubStreamEvent", () => {
  it.effect.each<RenderCase>([
    [
      "pull_request opened",
      "pull_request",
      pullRequestOpened,
      expected(
        PR_THREAD,
        PR_TITLE,
        "**ada** opened [#42](https://github.com/acme/api/pull/42) · `ada/rate-limit` → `main`\n\nAdds a token bucket per stream.\n\n- 60 requests per minute\n- `Retry-After` on 429",
      ),
    ],
    [
      "pull_request merged",
      "pull_request",
      pullRequestMerged,
      expected(PR_THREAD, PR_TITLE, "Merged by **grace** into `main`"),
    ],
    [
      "pull_request closed",
      "pull_request",
      pullRequestClosed,
      expected(PR_THREAD, PR_TITLE, "Closed by **linus**"),
    ],
    [
      "pull_request reopened",
      "pull_request",
      pullRequestReopened,
      expected(PR_THREAD, PR_TITLE, "Reopened by **ada**"),
    ],
    [
      "pull_request ready_for_review",
      "pull_request",
      pullRequestReadyForReview,
      expected(PR_THREAD, PR_TITLE, "Marked ready for review by **ada**"),
    ],
    [
      "pull_request review_requested",
      "pull_request",
      pullRequestReviewRequested,
      expected(PR_THREAD, PR_TITLE, "Review requested from **grace**"),
    ],
    [
      "pull_request review_requested from a team",
      "pull_request",
      {
        ...pullRequestReviewRequested,
        requested_reviewer: undefined,
        requested_team: { name: "platform" },
      },
      expected(PR_THREAD, PR_TITLE, "Review requested from **platform**"),
    ],
    [
      "pull_request_review approved",
      "pull_request_review",
      pullRequestReviewSubmitted,
      expected(
        PR_THREAD,
        PR_TITLE,
        "**grace** approved [#42](https://github.com/acme/api/pull/42#pullrequestreview-2398765432)\n\nLooks good, ship it.",
      ),
    ],
    [
      "pull_request_review changes requested",
      "pull_request_review",
      {
        ...pullRequestReviewSubmitted,
        review: { ...pullRequestReviewSubmitted.review, state: "changes_requested", body: "" },
      },
      expected(
        PR_THREAD,
        PR_TITLE,
        "**grace** requested changes on [#42](https://github.com/acme/api/pull/42#pullrequestreview-2398765432)",
      ),
    ],
    [
      "pull_request_review commented",
      "pull_request_review",
      {
        ...pullRequestReviewSubmitted,
        review: { ...pullRequestReviewSubmitted.review, state: "commented", body: null },
      },
      expected(
        PR_THREAD,
        PR_TITLE,
        "**grace** reviewed [#42](https://github.com/acme/api/pull/42#pullrequestreview-2398765432)",
      ),
    ],
    [
      "issues opened",
      "issues",
      issuesOpened,
      expected(
        ISSUE_THREAD,
        ISSUE_TITLE,
        "**linus** opened [#17](https://github.com/acme/api/issues/17)\n\nEvery retry creates a new conversation instead of appending.",
      ),
    ],
    [
      "issues closed",
      "issues",
      issuesClosed,
      expected(ISSUE_THREAD, ISSUE_TITLE, "Closed by **ada**"),
    ],
    [
      "issues reopened",
      "issues",
      issuesReopened,
      expected(ISSUE_THREAD, ISSUE_TITLE, "Reopened by **linus**"),
    ],
    [
      "issue_comment created",
      "issue_comment",
      issueCommentCreated,
      expected(
        ISSUE_THREAD,
        ISSUE_TITLE,
        "**ada** [commented](https://github.com/acme/api/issues/17#issuecomment-2361234567):\n\nReproduced with **two** retries. Fix incoming.",
      ),
    ],
    [
      "release published",
      "release",
      releasePublished,
      expected(
        "release:acme/api@v2.4.0",
        "acme/api v2.4.0 Stream grouping",
        "## Highlights\n\n- Events group by thread key\n- Faster ingest",
      ),
    ],
    [
      "release published without name or body",
      "release",
      { ...releasePublished, release: { ...releasePublished.release, name: "", body: null } },
      expected("release:acme/api@v2.4.0", "acme/api v2.4.0", "Published by **grace**"),
    ],
    [
      "workflow_run completed",
      "workflow_run",
      workflowRunCompleted,
      expected(
        "workflow:acme/api:CI:main",
        "CI on main",
        "**failure** · [run #1287](https://github.com/acme/api/actions/runs/11223344556) · `c0ffee1`",
      ),
    ],
    [
      "push to the default branch",
      "push",
      pushDefaultBranch,
      expected(
        "push:acme/api:main",
        "Pushes to main",
        "- [a1b2c3d](https://github.com/acme/api/commit/a1b2c3d4e5f60718293a4b5c6d7e8f9012345678) feat(ingest): rate limit per stream · Ada\n- [b2c3d4e](https://github.com/acme/api/commit/b2c3d4e5f60718293a4b5c6d7e8f901234567890) fix: retry-after header · Grace",
      ),
    ],
  ])("maps %s", ([, event, json, output]) =>
    Effect.gen(function* () {
      expect(yield* rendered(event, json)).toStrictEqual(output);
    }),
  );

  it.effect("carries the delivery id, the github source, and no persona", () =>
    Effect.gen(function* () {
      const outcome = yield* decode("pull_request", pullRequestOpened);

      expect(outcome._tag).toBe("Event");
      if (outcome._tag !== "Event") return;
      expect(outcome.event.source).toBe("github");
      expect(outcome.event.idempotencyKey).toStrictEqual(Option.some(DELIVERY));
      expect(outcome.event.persona).toStrictEqual({
        displayName: Option.none(),
        avatarUrl: Option.none(),
      });
    }),
  );

  it.effect.each(["posts", "comments"] as const)("preserves push commit links in %s", (type) =>
    Effect.gen(function* () {
      const outcome = yield* decode("push", {
        ...pushDefaultBranch,
        ref: "refs/heads/dev",
        repository: { ...pushDefaultBranch.repository, default_branch: "dev" },
      });

      expect(outcome._tag).toBe("Event");
      if (outcome._tag !== "Event") return;

      const document = yield* prepareStreamDocument({ body: outcome.event.body, type });

      expect(document).toMatchObject({
        type: "doc",
        content: [
          {
            type: "bulletList",
            content: pushDefaultBranch.commits.map((commit) => ({
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "text",
                      text: commit.id.slice(0, 7),
                      marks: [{ type: "link", attrs: { href: commit.url } }],
                    },
                    { type: "text" },
                  ],
                },
              ],
            })),
          },
        ],
      });
    }),
  );

  it.effect("caps pushes at ten commits", () =>
    Effect.gen(function* () {
      const commits = Array.from({ length: 12 }, (_, index) => ({
        ...pushDefaultBranch.commits[0],
        id: `${index}`.padStart(40, "0"),
      }));
      const outcome = yield* decode("push", { ...pushDefaultBranch, commits });

      expect(outcome._tag).toBe("Event");
      if (outcome._tag !== "Event" || outcome.event.body._tag !== "Markdown") return;
      expect(outcome.event.body.markdown.split("\n")).toHaveLength(10);
    }),
  );

  it.effect("clips long bodies on a word boundary", () =>
    Effect.gen(function* () {
      const body = "word ".repeat(1000);
      const outcome = yield* decode("issues", {
        ...issuesOpened,
        issue: { ...issuesOpened.issue, body },
      });

      expect(outcome._tag).toBe("Event");
      if (outcome._tag !== "Event" || outcome.event.body._tag !== "Markdown") return;
      const [, clipped] = outcome.event.body.markdown.split("\n\n");
      expect(clipped).toBe(`${"word ".repeat(799)}word…`);
      expect(clipped.length).toBeLessThanOrEqual(4001);
    }),
  );

  it.effect("answers a ping", () =>
    Effect.gen(function* () {
      expect(yield* decode("ping", ping)).toStrictEqual(GithubStreamOutcome.Ping());
    }),
  );

  it.effect.each<IgnoredCase>([
    ["issue_comment", issueCommentEdited, "issue_comment.edited"],
    ["push", pushFeatureBranch, "push"],
    ["push", { ...pushDefaultBranch, commits: [] }, "push"],
    [
      "workflow_run",
      {
        ...workflowRunCompleted,
        workflow_run: { ...workflowRunCompleted.workflow_run, conclusion: "skipped" },
      },
      "workflow_run.completed",
    ],
    ["workflow_run", { ...workflowRunCompleted, action: "requested" }, "workflow_run.requested"],
    ["pull_request", { ...pullRequestOpened, action: "labeled" }, "pull_request.labeled"],
    ["star", { action: "created", repository: {} }, "star.created"],
    ["deployment_status", { deployment_status: {} }, "deployment_status"],
  ])("ignores %s as %s", ([event, json, kind]) =>
    Effect.gen(function* () {
      expect(yield* decode(event, json)).toStrictEqual(GithubStreamOutcome.Ignored({ kind }));
    }),
  );

  it.effect.each<readonly [string, string, unknown]>([
    ["a missing event header", "", pullRequestOpened],
    ["a malformed known event", "pull_request", { action: "opened", repository: {} }],
  ])("rejects %s", ([, event, json]) =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(decode(event, json));

      expect(exit).toStrictEqual(
        Exit.fail(new AppStreamInvalidPayloadError({ reason: "unrecognized-payload" })),
      );
    }),
  );
});

describe("verifyGithubSignature", () => {
  const token = "stream-url-token";
  const rawBody = JSON.stringify(pullRequestOpened);

  it.effect("accepts a matching signature for string and byte bodies", () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => sign(token, rawBody));

      yield* verifyGithubSignature({ token, rawBody, signature: Option.some(signature) });
      yield* verifyGithubSignature({
        token,
        rawBody: new TextEncoder().encode(rawBody),
        signature: Option.some(signature),
      });
    }),
  );

  it.effect("rejects a mismatched signature", () =>
    Effect.gen(function* () {
      const signature = yield* Effect.promise(() => sign("another-token", rawBody));

      const exit = yield* Effect.exit(
        verifyGithubSignature({ token, rawBody, signature: Option.some(signature) }),
      );

      expect(exit).toStrictEqual(Exit.fail(new AppStreamInvalidSignatureError()));
    }),
  );

  it.effect("rejects a malformed signature", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        verifyGithubSignature({ token, rawBody, signature: Option.some("sha256=nope") }),
      );

      expect(exit).toStrictEqual(Exit.fail(new AppStreamInvalidSignatureError()));
    }),
  );

  it.effect("succeeds without a signature", () =>
    verifyGithubSignature({ token, rawBody, signature: Option.none() }),
  );
});
