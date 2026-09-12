import type { HttpClient } from "@effect/platform";
import type { RepositorySummary } from "#ai/tools/coding/schemas";
import { HttpClientRequest } from "@effect/platform";
import { Effect, Schema } from "effect";
import {
  CodingBranchRejectedError,
  CodingGithubUnavailableError,
  CodingProtectedBranchError,
} from "#ai/tools/coding/errors";
import { executeJson, GITHUB_API_BASE, headers } from "./githubCodingRequests";

const CONFIGURATION_BRANCH_BASE = "reintersect/configure-agent-workspace";
const CONFIGURATION_BRANCH_OPERATION = "check which branch names are free";

const configurationBranchUnavailable = () =>
  new CodingGithubUnavailableError({
    operation: CONFIGURATION_BRANCH_OPERATION,
    message: `GitHub couldn't ${CONFIGURATION_BRANCH_OPERATION}.`,
  });

export const assertBranchWritable = Effect.fn("githubCoding.assertBranchWritable")(
  function* (options: { readonly repository: RepositorySummary; readonly branch: string }) {
    if (options.branch === options.repository.defaultBranch) {
      return yield* new CodingProtectedBranchError({
        branch: options.branch,
        repository: options.repository.fullName,
        message: "The default branch can only receive changes through a pull request.",
      });
    }

    if (!/^reintersect\/[a-z0-9]+(?:-[a-z0-9]+){2,6}(?:-\d+)?$/.test(options.branch)) {
      return yield* new CodingBranchRejectedError({
        branch: options.branch,
        message:
          "Branch names must start with reintersect/ and use three to seven lowercase words joined by hyphens, like reintersect/add-search-filters.",
      });
    }
  },
);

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
