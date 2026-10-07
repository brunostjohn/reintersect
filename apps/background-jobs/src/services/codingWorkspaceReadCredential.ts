import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { RepositoryCredentialOptions } from "./githubCodingTypes";
import { Effect, Redacted } from "effect";
import { GithubCoding } from "#services/githubCoding";
import {
  basicAuthorizationHeader,
  repositoryGitUrl,
  runIsolatedGit,
} from "./codingWorkspaceGitIsolation";
import { environmentFailure } from "./codingWorkspaceHelpers";

export const withReadCredential = Effect.fn("codingWorkspace.withReadCredential")(function* <
  A,
  E,
  R,
>(credential: RepositoryCredentialOptions, use: (header: string) => Effect.Effect<A, E, R>) {
  const github = yield* GithubCoding;

  return yield* Effect.acquireUseRelease(
    github.readCredential(credential),
    ({ token }) => use(basicAuthorizationHeader(Redacted.value(token))),
    ({ token }) =>
      github
        .revokeCredential(token)
        .pipe(
          Effect.catchTag("CodingGithubUnavailableError", (error) =>
            Effect.logWarning("Could not revoke the read credential", { message: error.message }),
          ),
        ),
  );
});

interface FetchCommitsWithReadCredentialOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly localPath: string;
  readonly credential: RepositoryCredentialOptions;
  readonly fullName: string;
  readonly commits: ReadonlyArray<string>;
}

export const fetchCommitsWithReadCredential = Effect.fn(
  "codingWorkspace.fetchCommitsWithReadCredential",
)(function* ({
  sandbox,
  localPath,
  credential,
  fullName,
  commits,
}: FetchCommitsWithReadCredentialOptions) {
  const url = repositoryGitUrl(fullName);

  return yield* withReadCredential(credential, (header) =>
    runIsolatedGit({
      sandbox,
      cwd: localPath,
      url,
      header,
      args: [
        "fetch",
        "--no-tags",
        "--recurse-submodules=no",
        "--no-auto-maintenance",
        "--no-write-fetch-head",
        url,
        ...commits,
      ],
    }).pipe(environmentFailure("fetch the latest commits from GitHub")),
  );
});

interface CloneWithReadCredentialOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly credential: RepositoryCredentialOptions;
  readonly fullName: string;
  readonly branch: string;
  readonly path: string;
}

export const cloneWithReadCredential = Effect.fn("codingWorkspace.cloneWithReadCredential")(
  function* ({ sandbox, credential, fullName, branch, path }: CloneWithReadCredentialOptions) {
    const url = repositoryGitUrl(fullName);

    return yield* withReadCredential(credential, (header) =>
      runIsolatedGit({
        sandbox,
        url,
        header,
        args: ["clone", "--depth", "1", "--branch", branch, "--", url, path],
      }).pipe(environmentFailure("clone the repository")),
    );
  },
);
