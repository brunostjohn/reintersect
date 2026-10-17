import type { HttpClient } from "@effect/platform";
import type { RepositorySummary } from "#ai/tools/coding/schemas";
import { HttpClientRequest } from "@effect/platform";
import { Effect, Match, Option, Schema } from "effect";
import {
  CodingBranchRejectedError,
  CodingGithubUnavailableError,
  CodingProtectedBranchError,
} from "#ai/tools/coding/errors";
import {
  type GithubPullRequest,
  PullRequestSchema,
  pullRequestState,
} from "./githubCodingPullRequestSchemas";
import { executeJson, executeOptionalJson, GITHUB_API_BASE, headers } from "./githubCodingRequests";

const CONFIGURATION_BRANCH_BASE = "reintersect/configure-agent-workspace";
const CONFIGURATION_BRANCH_OPERATION = "check which branch names are free";
const BRANCH_HEAD_OPERATION = "read the branch for this task";
const GITHUB_NOT_FOUND = 404;
const GITHUB_EMPTY_REPOSITORY = 409;

const BranchReferenceSchema = Schema.Struct({
  object: Schema.Struct({ sha: Schema.String, type: Schema.String }),
});

const configurationBranchUnavailable = () =>
  new CodingGithubUnavailableError({
    operation: CONFIGURATION_BRANCH_OPERATION,
    message: `GitHub couldn't ${CONFIGURATION_BRANCH_OPERATION}.`,
  });

interface AssertBranchWritableOptions {
  readonly repository: RepositorySummary;
  readonly branch: string;
  readonly handed?: boolean;
}

export const assertBranchWritable = Effect.fn("githubCoding.assertBranchWritable")(function* (
  options: AssertBranchWritableOptions,
) {
  if (options.branch === options.repository.defaultBranch) {
    return yield* new CodingProtectedBranchError({
      branch: options.branch,
      repository: options.repository.fullName,
      message: "The default branch can only receive changes through a pull request.",
    });
  }

  if (
    options.handed !== true &&
    !/^reintersect\/[a-z0-9]+(?:-[a-z0-9]+){2,6}(?:-\d+)?$/.test(options.branch)
  ) {
    return yield* new CodingBranchRejectedError({
      branch: options.branch,
      message:
        "Branch names must start with reintersect/ and use three to seven lowercase words joined by hyphens, like reintersect/add-search-filters.",
    });
  }
});

export const assertBranchUnprotected = Effect.fn("githubCoding.assertBranchUnprotected")(
  function* (options: {
    readonly client: HttpClient.HttpClient;
    readonly accessToken: string;
    readonly repository: RepositorySummary;
    readonly branch: string;
  }) {
    const rules = yield* executeJson({
      client: options.client,
      request: HttpClientRequest.get(
        `${GITHUB_API_BASE}/repos/${options.repository.fullName}/rules/branches/${encodeURIComponent(options.branch)}?per_page=100`,
      ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
      schema: Schema.Array(Schema.Struct({ type: Schema.String })),
      operation: "check the branch protection rules",
    });
    if (rules.length > 0) {
      return yield* new CodingProtectedBranchError({
        branch: options.branch,
        repository: options.repository.fullName,
        message: "A GitHub ruleset protects this branch.",
      });
    }
  },
);

interface ReadBranchHeadOptions {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: RepositorySummary;
  readonly branch: string;
}

export const readBranchHead = Effect.fn("githubCoding.readBranchHead")(function* (
  options: ReadBranchHeadOptions,
) {
  const reference = yield* executeOptionalJson({
    client: options.client,
    request: HttpClientRequest.get(
      `${GITHUB_API_BASE}/repos/${options.repository.fullName}/git/ref/heads/${encodeURIComponent(options.branch)}`,
    ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
    schema: BranchReferenceSchema,
    operation: BRANCH_HEAD_OPERATION,
    missingStatuses: [GITHUB_NOT_FOUND, GITHUB_EMPTY_REPOSITORY],
  });
  if (Option.exists(reference, ({ object }) => object.type !== "commit")) {
    return yield* new CodingGithubUnavailableError({
      operation: BRANCH_HEAD_OPERATION,
      message: "The branch for this task on GitHub doesn't point at a commit.",
    });
  }

  return Option.map(reference, ({ object }) => object.sha);
});

export const selectConfigurationBranch = Effect.fn("githubCoding.selectConfigurationBranch")(
  function* (options: {
    readonly client: HttpClient.HttpClient;
    readonly access: {
      readonly repository: RepositorySummary;
      readonly accessToken: string;
    };
    readonly excludedBranches?: ReadonlyArray<string>;
  }) {
    const excluded = new Set(options.excludedBranches ?? []);
    const candidates = [
      CONFIGURATION_BRANCH_BASE,
      ...Array.from({ length: 99 }, (_, index) => `${CONFIGURATION_BRANCH_BASE}-${index + 2}`),
    ];

    for (const candidate of candidates) {
      if (excluded.has(candidate)) continue;
      const reference = yield* options.client
        .execute(
          HttpClientRequest.get(
            `${GITHUB_API_BASE}/repos/${options.access.repository.fullName}/git/ref/heads/${encodeURIComponent(candidate)}`,
          ).pipe(HttpClientRequest.setHeaders(headers(options.access.accessToken))),
        )
        .pipe(
          Effect.tapErrorCause((cause) =>
            Effect.logWarning("A GitHub coding operation failed", cause).pipe(
              Effect.annotateLogs({ operation: CONFIGURATION_BRANCH_OPERATION }),
            ),
          ),
          Effect.mapError(configurationBranchUnavailable),
        );
      if (reference.status === 404) return candidate;
      if (reference.status !== 200) return yield* configurationBranchUnavailable();
    }

    return yield* new CodingBranchRejectedError({
      branch: CONFIGURATION_BRANCH_BASE,
      message: "Every available setup branch name is already taken in this repository.",
    });
  },
);

interface BaseBranchHeadOptions extends ReadBranchHeadOptions {
  readonly base: string;
}

export const baseBranchHead = Effect.fn("githubCoding.baseBranchHead")(function* (
  options: BaseBranchHeadOptions,
) {
  if (options.base === options.branch) {
    return yield* new CodingBranchRejectedError({
      branch: options.base,
      message: "A pull request can't use its own branch as its base.",
      suggestedRecovery: "Pass the branch this work should merge into, or omit base.",
    });
  }

  return yield* readBranchHead({ ...options, branch: options.base }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () =>
          Effect.fail(
            new CodingBranchRejectedError({
              branch: options.base,
              message: `GitHub has no branch named ${options.base} in ${options.repository.fullName} to use as the base.`,
              suggestedRecovery: "Check the base branch name, then submit again.",
            }),
          ),
        onSome: Effect.succeed,
      }),
    ),
  );
});

const HANDED_BRANCH_OPERATION = "read the pull request to continue";

export type HandedBranchTarget =
  | { readonly _tag: "Branch"; readonly branch: string }
  | { readonly _tag: "PullRequest"; readonly number: number };

interface ResolveHandedBranchOptions {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: RepositorySummary;
  readonly target: HandedBranchTarget;
}

const handedPullRequest = Effect.fn("githubCoding.handedPullRequest")(function* (
  options: ResolveHandedBranchOptions,
  pullRequestNumber: number,
) {
  const pullRequest = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(
      `${GITHUB_API_BASE}/repos/${options.repository.fullName}/pulls/${pullRequestNumber}`,
    ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
    schema: PullRequestSchema,
    operation: HANDED_BRANCH_OPERATION,
  });
  const state = pullRequestState(pullRequest.merged, pullRequest.state);
  const sameRepository =
    pullRequest.head.repo?.full_name.toLowerCase() === options.repository.fullName.toLowerCase();
  if (!sameRepository) {
    return yield* new CodingBranchRejectedError({
      branch: pullRequest.head.ref,
      message: `Pull request #${pullRequestNumber} comes from a fork, and Reintersect can only continue branches in ${options.repository.fullName}.`,
      suggestedRecovery: "Tell the user, or open a new branch and pull request instead.",
    });
  }
  if (state !== "open") {
    return yield* new CodingBranchRejectedError({
      branch: pullRequest.head.ref,
      message: `Pull request #${pullRequestNumber} is ${state}, so there is nothing to continue.`,
      suggestedRecovery: "Ask the user whether to open a new branch and pull request instead.",
    });
  }

  return pullRequest;
});

export const resolveHandedBranch = Effect.fn("githubCoding.resolveHandedBranch")(function* (
  options: ResolveHandedBranchOptions,
) {
  const { branch, pullRequest } = yield* Match.valueTags(options.target, {
    Branch: ({ branch: named }) =>
      Effect.succeed({ branch: named, pullRequest: Option.none<GithubPullRequest>() }),
    PullRequest: ({ number }) =>
      handedPullRequest(options, number).pipe(
        Effect.map((handed) => ({ branch: handed.head.ref, pullRequest: Option.some(handed) })),
      ),
  });

  yield* assertBranchWritable({ repository: options.repository, branch, handed: true });
  yield* assertBranchUnprotected({ ...options, branch });

  const tip = yield* readBranchHead({ ...options, branch }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () =>
          Effect.fail(
            new CodingBranchRejectedError({
              branch,
              message: `GitHub has no branch named ${branch} in ${options.repository.fullName}.`,
              suggestedRecovery:
                "Check the branch name with the user, then open the repository again.",
            }),
          ),
        onSome: Effect.succeed,
      }),
    ),
  );

  return { branch, tip, pullRequest };
});
