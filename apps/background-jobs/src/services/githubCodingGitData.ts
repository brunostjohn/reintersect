import type { RepositorySummary } from "#ai/tools/coding/schemas";
import { type HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Array, Effect, Schema } from "effect";
import { CodingCommitRejectedError, CodingGithubUnavailableError } from "#ai/tools/coding/errors";

const GITHUB_API_BASE = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";

const GitBlobSchema = Schema.Struct({ sha: Schema.String });

const GitCommitIdentitySchema = Schema.Struct({
  name: Schema.String,
  email: Schema.String,
  date: Schema.String,
});

const GitCommitSchema = Schema.Struct({
  sha: Schema.String,
  tree: Schema.Struct({ sha: Schema.String }),
  message: Schema.optional(Schema.String),
  author: Schema.optional(Schema.NullOr(GitCommitIdentitySchema)),
  committer: Schema.optional(Schema.NullOr(GitCommitIdentitySchema)),
  parents: Schema.optional(Schema.Array(Schema.Struct({ sha: Schema.String }))),
});

type GitCommit = Schema.Schema.Type<typeof GitCommitSchema>;

const GitTreeSchema = Schema.Struct({ sha: Schema.String });

const GitReferenceSchema = Schema.Struct({
  ref: Schema.String,
  object: Schema.Struct({ sha: Schema.String, type: Schema.String }),
});

const GitRecursiveTreeSchema = Schema.Struct({
  sha: Schema.String,
  truncated: Schema.Boolean,
  tree: Schema.Array(
    Schema.Struct({
      path: Schema.String,
      mode: Schema.String,
      type: Schema.String,
      sha: Schema.String,
    }),
  ),
});

export interface GithubTreeEntry {
  readonly path: string;
  readonly mode: "100644" | "100755" | "120000" | "160000";
  readonly type: "blob" | "commit";
  readonly sha: string | null;
  readonly contentBase64?: string;
}

export interface GithubCommitIdentity {
  readonly name: string;
  readonly email: string;
  readonly date: string;
}

export interface GithubPublishCommit {
  readonly message: string;
  readonly entries: ReadonlyArray<GithubTreeEntry>;
  readonly author: GithubCommitIdentity;
  readonly committer: GithubCommitIdentity;
}

export interface GithubPublishBranchOptions {
  readonly orgId: string;
  readonly repository: RepositorySummary;
  readonly branch: string;
  readonly baseSha: string;
  readonly publishedHeadSha: string | null;
  readonly commits: ReadonlyArray<GithubPublishCommit>;
  readonly preserveExistingCommitAttribution?: boolean;
}

interface PublishGitDataOptions {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: string;
  readonly branch: string;
  readonly baseSha: string;
  readonly publishedHeadSha: string | null;
  readonly commits: ReadonlyArray<GithubPublishCommit>;
  readonly preserveExistingCommitAttribution?: boolean;
}

interface ReplayCursor {
  readonly parentSha: string;
  readonly treeSha: string;
  readonly created: boolean;
}

type PublicationOrigin =
  | { readonly _tag: "Recovered"; readonly sha: string }
  | { readonly _tag: "Replay"; readonly cursor: ReplayCursor };

const replayFrom = (parentSha: string, treeSha: string): PublicationOrigin => ({
  _tag: "Replay",
  cursor: { parentSha, treeSha, created: false },
});

const recovered = (sha: string): PublicationOrigin => ({ _tag: "Recovered", sha });

const headers = (accessToken: string) => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${accessToken}`,
  "X-GitHub-Api-Version": GITHUB_API_VERSION,
});

const commitIdentityMatches = (
  actual: Schema.Schema.Type<typeof GitCommitIdentitySchema> | null | undefined,
  expected: GithubCommitIdentity,
) => {
  if (actual === null || actual === undefined) return false;
  if (actual.name !== expected.name || actual.email !== expected.email) return false;

  const actualDate = Date.parse(actual.date);
  const expectedDate = Date.parse(expected.date);

  return (
    Number.isFinite(actualDate) && Number.isFinite(expectedDate) && actualDate === expectedDate
  );
};

const executeJson = Effect.fn("githubCodingGitData.executeJson")(function* <A, I, R>(options: {
  readonly client: HttpClient.HttpClient;
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly schema: Schema.Schema<A, I, R>;
  readonly operation: string;
}) {
  return yield* options.client.execute(options.request).pipe(
    Effect.andThen(HttpClientResponse.filterStatusOk),
    Effect.andThen(HttpClientResponse.schemaBodyJson(options.schema)),
    Effect.tapErrorCause((cause) =>
      Effect.logWarning("A GitHub coding request failed", cause).pipe(
        Effect.annotateLogs({ operation: options.operation }),
      ),
    ),
    Effect.mapError(
      () =>
        new CodingGithubUnavailableError({
          operation: options.operation,
          message: `GitHub couldn't ${options.operation}.`,
        }),
    ),
  );
});

interface RemoteHistoryOptions {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: string;
  readonly commit: GitCommit;
  readonly commits: ReadonlyArray<GithubPublishCommit>;
}

const remoteHistoryMatches = (
  options: RemoteHistoryOptions,
): Effect.Effect<boolean, CodingGithubUnavailableError> =>
  Effect.gen(function* () {
    const [expected, ...remaining] = options.commits;
    if (expected === undefined) return true;
    if (
      options.commit.message !== expected.message ||
      !commitIdentityMatches(options.commit.author, expected.author) ||
      !commitIdentityMatches(options.commit.committer, expected.committer)
    ) {
      return false;
    }
    if (remaining.length === 0) return true;

    const parentSha = options.commit.parents?.[0]?.sha;
    if (parentSha === undefined) return false;

    const parent = yield* executeJson({
      client: options.client,
      request: HttpClientRequest.get(
        `${GITHUB_API_BASE}/repos/${options.repository}/git/commits/${parentSha}`,
      ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
      schema: GitCommitSchema,
      operation: "read the existing commits on the branch for this task",
    });

    return yield* remoteHistoryMatches({ ...options, commit: parent, commits: remaining });
  });

const optionalReference = Effect.fn("githubCodingGitData.optionalReference")(function* (options: {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: string;
  readonly branch: string;
}) {
  const response = yield* options.client
    .execute(
      HttpClientRequest.get(
        `${GITHUB_API_BASE}/repos/${options.repository}/git/ref/heads/${encodeURIComponent(options.branch)}`,
      ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
    )
    .pipe(
      Effect.mapError(
        () =>
          new CodingGithubUnavailableError({
            operation: "read the branch for this task",
            message: "GitHub couldn't read the branch for this task.",
          }),
      ),
    );
  if (response.status === 404) return null;

  return yield* HttpClientResponse.schemaBodyJson(GitReferenceSchema)(response).pipe(
    Effect.mapError(
      () =>
        new CodingGithubUnavailableError({
          operation: "read the branch for this task",
          message: "GitHub couldn't read the branch for this task.",
        }),
    ),
  );
});

const treeLeaves = Effect.fn("githubCodingGitData.treeLeaves")(function* (options: {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: string;
  readonly treeSha: string;
}) {
  const tree = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(
      `${GITHUB_API_BASE}/repos/${options.repository}/git/trees/${options.treeSha}?recursive=1`,
    ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
    schema: GitRecursiveTreeSchema,
    operation: "read the repository's files",
  });
  if (tree.truncated) {
    return yield* new CodingGithubUnavailableError({
      operation: "compare the branch for this task with the local files",
      message: "GitHub returned only part of the repository's file list.",
    });
  }

  return new Map(
    tree.tree
      .filter(({ type }) => type !== "tree")
      .map(({ path, mode, type, sha }) => [path, `${mode}:${type}:${sha}`] as const),
  );
});

const treeMatches = Effect.fn("githubCodingGitData.treeMatches")(function* (options: {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: string;
  readonly baseTreeSha: string;
  readonly publishedTreeSha: string;
  readonly entries: ReadonlyArray<GithubTreeEntry>;
}) {
  const desired = yield* treeLeaves({ ...options, treeSha: options.baseTreeSha });
  const published = yield* treeLeaves({ ...options, treeSha: options.publishedTreeSha });

  for (const entry of options.entries) {
    if (entry.sha === null) desired.delete(entry.path);
    else desired.set(entry.path, `${entry.mode}:${entry.type}:${entry.sha}`);
  }

  if (desired.size !== published.size) return false;

  return Array.every(Array.fromIterable(desired), ([path, value]) => published.get(path) === value);
});

const publicationOrigin = Effect.fn("githubCodingGitData.publicationOrigin")(function* (
  options: PublishGitDataOptions & { readonly baseTreeSha: string },
) {
  const reference = yield* optionalReference(options);
  if (
    options.publishedHeadSha !== null &&
    (reference?.object.type !== "commit" || reference.object.sha !== options.publishedHeadSha)
  ) {
    return yield* new CodingGithubUnavailableError({
      operation: "update the branch for this task",
      message: "The branch for this task changed on GitHub outside this coding environment.",
    });
  }
  if (reference !== null && reference.object.type !== "commit") {
    return yield* new CodingGithubUnavailableError({
      operation: "reuse the existing branch for this task",
      message: "The branch for this task on GitHub doesn't point at a commit.",
    });
  }
  if (reference === null) return replayFrom(options.baseSha, options.baseTreeSha);

  const commit = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(
      `${GITHUB_API_BASE}/repos/${options.repository}/git/commits/${reference.object.sha}`,
    ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
    schema: GitCommitSchema,
    operation: "read the latest commit on the branch for this task",
  });
  if (options.publishedHeadSha !== null) return replayFrom(commit.sha, commit.tree.sha);

  const matches = yield* treeMatches({
    ...options,
    publishedTreeSha: commit.tree.sha,
    entries: Array.flatMap(options.commits, ({ entries }) => entries),
  });
  if (!matches) {
    return yield* new CodingGithubUnavailableError({
      operation: "reuse the existing branch for this task",
      message:
        "The branch for this task on GitHub doesn't match the files in this coding environment.",
    });
  }

  const [expected] = options.commits;
  if (
    options.preserveExistingCommitAttribution &&
    options.commits.length === 1 &&
    expected !== undefined &&
    commit.parents?.length === 1 &&
    commit.parents[0]?.sha === options.baseSha &&
    commit.message?.split("\n", 1)[0] === expected.message.split("\n", 1)[0]
  ) {
    return recovered(commit.sha);
  }

  const historyMatches = yield* remoteHistoryMatches({
    client: options.client,
    accessToken: options.accessToken,
    repository: options.repository,
    commit,
    commits: Array.reverse(options.commits),
  });
  if (!historyMatches) {
    return yield* new CodingGithubUnavailableError({
      operation: "reuse the existing branch for this task",
      message:
        "The branch for this task on GitHub has different commit attribution from this coding environment.",
    });
  }

  return recovered(commit.sha);
});

const replayCommit = Effect.fn("githubCodingGitData.replayCommit")(function* (options: {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: string;
  readonly cursor: ReplayCursor;
  readonly commit: GithubPublishCommit;
}) {
  if (options.commit.entries.length === 0) return options.cursor;

  const blobShas = yield* Effect.forEach(
    options.commit.entries,
    (entry) =>
      entry.type === "blob" && entry.sha !== null
        ? executeJson({
            client: options.client,
            request: HttpClientRequest.post(
              `${GITHUB_API_BASE}/repos/${options.repository}/git/blobs`,
            ).pipe(
              HttpClientRequest.setHeaders(headers(options.accessToken)),
              HttpClientRequest.bodyUnsafeJson({
                content: entry.contentBase64,
                encoding: "base64",
              }),
            ),
            schema: GitBlobSchema,
            operation: "upload a file",
          }).pipe(Effect.map(({ sha }) => [entry.sha, sha] as const))
        : Effect.succeed([entry.sha, entry.sha] as const),
    { concurrency: 4 },
  );
  const uploadedBlobs = new Map(blobShas);
  const tree = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.post(
      `${GITHUB_API_BASE}/repos/${options.repository}/git/trees`,
    ).pipe(
      HttpClientRequest.setHeaders(headers(options.accessToken)),
      HttpClientRequest.bodyUnsafeJson({
        base_tree: options.cursor.treeSha,
        tree: Array.map(options.commit.entries, (entry) => ({
          path: entry.path,
          mode: entry.mode,
          type: entry.type,
          sha: entry.sha === null ? null : uploadedBlobs.get(entry.sha),
        })),
      }),
    ),
    schema: GitTreeSchema,
    operation: "record the changed files",
  });
  if (tree.sha === options.cursor.treeSha) return options.cursor;

  const createdCommit = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.post(
      `${GITHUB_API_BASE}/repos/${options.repository}/git/commits`,
    ).pipe(
      HttpClientRequest.setHeaders(headers(options.accessToken)),
      HttpClientRequest.bodyUnsafeJson({
        message: options.commit.message,
        tree: tree.sha,
        parents: [options.cursor.parentSha],
        author: options.commit.author,
        committer: options.commit.committer,
      }),
    ),
    schema: GitCommitSchema,
    operation: "create a commit",
  });

  const advanced: ReplayCursor = { parentSha: createdCommit.sha, treeSha: tree.sha, created: true };

  return advanced;
});

export const publishGitData = Effect.fn("githubCodingGitData.publish")(function* (
  options: PublishGitDataOptions,
) {
  const baseCommit = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(
      `${GITHUB_API_BASE}/repos/${options.repository}/git/commits/${options.baseSha}`,
    ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
    schema: GitCommitSchema,
    operation: "read the commit this work started from",
  });
  const origin = yield* publicationOrigin({ ...options, baseTreeSha: baseCommit.tree.sha });
  if (origin._tag === "Recovered") return origin.sha;

  const replayed = yield* Effect.reduce(options.commits, origin.cursor, (cursor, commit) =>
    replayCommit({ ...options, cursor, commit }),
  );
  if (!replayed.created && options.publishedHeadSha !== null) return replayed.parentSha;
  if (!replayed.created) {
    return yield* new CodingCommitRejectedError({
      message: "Commit the repository changes before pushing the branch for this task.",
    });
  }

  const encodedBranch = encodeURIComponent(options.branch);
  const referenceRequest =
    options.publishedHeadSha !== null
      ? HttpClientRequest.patch(
          `${GITHUB_API_BASE}/repos/${options.repository}/git/refs/heads/${encodedBranch}`,
        ).pipe(
          HttpClientRequest.setHeaders(headers(options.accessToken)),
          HttpClientRequest.bodyUnsafeJson({ sha: replayed.parentSha, force: false }),
        )
      : HttpClientRequest.post(`${GITHUB_API_BASE}/repos/${options.repository}/git/refs`).pipe(
          HttpClientRequest.setHeaders(headers(options.accessToken)),
          HttpClientRequest.bodyUnsafeJson({
            ref: `refs/heads/${options.branch}`,
            sha: replayed.parentSha,
          }),
        );
  const publishedReference = yield* executeJson({
    client: options.client,
    request: referenceRequest,
    schema: GitReferenceSchema,
    operation:
      options.publishedHeadSha !== null
        ? "update the branch for this task"
        : "create the branch for this task",
  });

  if (
    publishedReference.object.type !== "commit" ||
    publishedReference.object.sha !== replayed.parentSha
  ) {
    return yield* new CodingGithubUnavailableError({
      operation: "push the branch for this task",
      message: "GitHub didn't record the expected commit on the branch for this task.",
    });
  }

  return publishedReference.object.sha;
});
