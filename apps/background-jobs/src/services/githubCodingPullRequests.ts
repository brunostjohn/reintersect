import type { RepositorySummary } from "#ai/tools/coding/schemas";
import type { GithubPullRequest } from "./githubCodingPullRequestSchemas";
import { type HttpClient, HttpClientRequest } from "@effect/platform";
import { Array, Config, Effect, Option } from "effect";
import { CodingGithubUnavailableError } from "#ai/tools/coding/errors";
import {
  GithubAppSchema,
  GithubBotSchema,
  githubAuthor,
  PullRequestSchema,
  PullRequestsSchema,
  pullRequestState,
} from "./githubCodingPullRequestSchemas";
import { executeJson, GITHUB_API_BASE, headers } from "./githubCodingRequests";

export interface GithubAppBotIdentity {
  readonly id: number;
  readonly login: string;
}

export interface SubmitGithubDraftOptions {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: RepositorySummary;
  readonly branch: string;
  readonly title: string;
  readonly body: string;
  readonly pullRequestNumber: number | null;
  readonly publishedHeadSha: string;
  readonly base?: string;
  readonly updateContent?: boolean;
}

export const configuredGithubAppBotIdentity = Effect.fn(
  "githubCodingPullRequests.configuredAppBotIdentity",
)(function* (options: { readonly client: HttpClient.HttpClient; readonly accessToken: string }) {
  const configuredSlug = yield* Config.string("GITHUB_APP_SLUG").pipe(
    Effect.mapError(
      () =>
        new CodingGithubUnavailableError({
          operation: "read the configured GitHub App identity",
          message: "The configured GitHub App identity is unavailable.",
        }),
    ),
  );
  const app = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(
      `${GITHUB_API_BASE}/apps/${encodeURIComponent(configuredSlug)}`,
    ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
    schema: GithubAppSchema,
    operation: "read the configured GitHub App identity",
  });
  if (app.slug !== configuredSlug) {
    return yield* new CodingGithubUnavailableError({
      operation: "verify the configured GitHub App identity",
      message: "GitHub returned a different App from the one configured for Reintersect.",
    });
  }

  const botLogin = `${app.slug}[bot]`;
  const bot = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(`${GITHUB_API_BASE}/users/${encodeURIComponent(botLogin)}`).pipe(
      HttpClientRequest.setHeaders(headers(options.accessToken)),
    ),
    schema: GithubBotSchema,
    operation: "read the configured GitHub App bot identity",
  });
  if (bot.login !== botLogin) {
    return yield* new CodingGithubUnavailableError({
      operation: "verify the configured GitHub App bot identity",
      message: "GitHub returned a different bot from the one configured for Reintersect.",
    });
  }

  return { id: bot.id, login: bot.login } satisfies GithubAppBotIdentity;
});

const discoverPullRequest = Effect.fn("githubCodingPullRequests.discoverPullRequest")(function* (
  options: SubmitGithubDraftOptions,
) {
  if (options.pullRequestNumber !== null) return options.pullRequestNumber;

  const discovered = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(
      `${GITHUB_API_BASE}/repos/${options.repository.fullName}/pulls?state=open&head=${encodeURIComponent(`${options.repository.owner}:${options.branch}`)}&per_page=100`,
    ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
    schema: PullRequestsSchema,
    operation: "look for an existing pull request",
  });
  const matching = Array.filter(
    discovered,
    ({ head, state }) =>
      state === "open" &&
      head.ref === options.branch &&
      head.label === `${options.repository.owner}:${options.branch}`,
  );
  if (matching.length > 1) {
    return yield* new CodingGithubUnavailableError({
      operation: "look for an existing pull request",
      message: "More than one open pull request already points at this branch.",
      suggestedRecovery: "Close all but one of them on GitHub, then try again.",
    });
  }

  return Option.getOrNull(Array.head(matching))?.number ?? null;
});

const createGithubDraft = Effect.fn("githubCodingPullRequests.createDraft")(function* (
  options: SubmitGithubDraftOptions,
) {
  const appBotIdentity = yield* configuredGithubAppBotIdentity({
    client: options.client,
    accessToken: options.accessToken,
  });
  const created = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.post(
      `${GITHUB_API_BASE}/repos/${options.repository.fullName}/pulls`,
    ).pipe(
      HttpClientRequest.setHeaders(headers(options.accessToken)),
      HttpClientRequest.bodyUnsafeJson({
        title: options.title,
        body: options.body,
        head: options.branch,
        base: options.base ?? options.repository.defaultBranch,
        draft: true,
      }),
    ),
    schema: PullRequestSchema,
    operation: "create the draft pull request",
  });
  if (!created.draft || created.state !== "open") {
    return yield* new CodingGithubUnavailableError({
      operation: "submit the draft pull request",
      message: "GitHub didn't keep the pull request as an open draft.",
    });
  }
  if (created.user?.id !== appBotIdentity.id) {
    return yield* new CodingGithubUnavailableError({
      operation: "verify the draft pull request creator",
      message: "GitHub didn't create the pull request as the configured Reintersect App.",
    });
  }

  return created;
});

interface PullRequestChanges {
  readonly title?: string;
  readonly body?: string;
  readonly base?: string;
}

interface UpdateGithubPullRequestOptions {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: RepositorySummary;
  readonly changes: PullRequestChanges;
  readonly number: number;
}

const updateGithubPullRequest = Effect.fn("githubCodingPullRequests.update")(
  (options: UpdateGithubPullRequestOptions) =>
    executeJson({
      client: options.client,
      request: HttpClientRequest.patch(
        `${GITHUB_API_BASE}/repos/${options.repository.fullName}/pulls/${options.number}`,
      ).pipe(
        HttpClientRequest.setHeaders(headers(options.accessToken)),
        HttpClientRequest.bodyUnsafeJson(options.changes),
      ),
      schema: PullRequestSchema,
      operation: "update the pull request",
    }),
);

const openedByReintersect = (pullRequest: GithubPullRequest) =>
  Config.string("GITHUB_APP_SLUG").pipe(
    Effect.map((slug) => pullRequest.user?.login === `${slug}[bot]`),
    Effect.orElseSucceed(() => false),
  );

const pullRequestChanges = Effect.fn("githubCodingPullRequests.changes")(function* (
  options: SubmitGithubDraftOptions,
  existing: GithubPullRequest,
) {
  const ownContent = options.updateContent !== false && (yield* openedByReintersect(existing));

  return {
    ...(ownContent && { title: options.title, body: options.body }),
    ...(options.base !== undefined && options.base !== existing.base.ref && { base: options.base }),
  } satisfies PullRequestChanges;
});

interface SubmissionOptions {
  readonly repository: RepositorySummary;
  readonly pullRequest: GithubPullRequest;
  readonly status: "created" | "updated" | "recreated";
  readonly previousNumber?: number;
}

const submission = (options: SubmissionOptions) => ({
  repository: options.repository.fullName,
  number: options.pullRequest.number,
  title: options.pullRequest.title,
  url: options.pullRequest.html_url,
  draft: options.pullRequest.draft,
  state: pullRequestState(options.pullRequest.merged, options.pullRequest.state),
  branch: options.pullRequest.head.ref,
  author: githubAuthor(options.pullRequest.user),
  status: options.status,
  previousNumber: options.previousNumber,
});

export const submitGithubDraft = Effect.fn("githubCodingPullRequests.submit")(function* (
  options: SubmitGithubDraftOptions,
) {
  const stored = yield* discoverPullRequest(options);
  if (stored === null) {
    const created = yield* createGithubDraft(options);

    return submission({ repository: options.repository, pullRequest: created, status: "created" });
  }

  const existing = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(
      `${GITHUB_API_BASE}/repos/${options.repository.fullName}/pulls/${stored}`,
    ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
    schema: PullRequestSchema,
    operation: "read the pull request",
  });
  if (existing.head.ref !== options.branch) {
    return yield* new CodingGithubUnavailableError({
      operation: "update the pull request",
      message:
        "The pull request Reintersect opened for this branch now points at a different branch.",
    });
  }

  const settled = pullRequestState(existing.merged, existing.state) !== "open";
  if (settled && existing.head.sha === options.publishedHeadSha) {
    return submission({ repository: options.repository, pullRequest: existing, status: "updated" });
  }
  if (settled) {
    const recreated = yield* createGithubDraft(options);

    return submission({
      repository: options.repository,
      pullRequest: recreated,
      status: "recreated",
      previousNumber: stored,
    });
  }

  const changes = yield* pullRequestChanges(options, existing);
  if (Array.isEmptyReadonlyArray(Object.keys(changes))) {
    return submission({ repository: options.repository, pullRequest: existing, status: "updated" });
  }

  const updated = yield* updateGithubPullRequest({
    client: options.client,
    accessToken: options.accessToken,
    repository: options.repository,
    changes,
    number: stored,
  });

  return submission({ repository: options.repository, pullRequest: updated, status: "updated" });
});
