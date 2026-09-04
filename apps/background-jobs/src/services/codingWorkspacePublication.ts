import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { GithubPublishCommit, GithubTreeEntry } from "./githubCodingGitData";
import { Array, Effect } from "effect";
import { CodingCommitRejectedError } from "#ai/tools/coding/errors";
import { shellQuote } from "./codingWorkspaceHelpers";

export const CONVENTIONAL_COMMIT_PATTERN =
  /^(?:build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(?:\([a-z0-9-]+\))?!?: .+/;

const gitMode = (mode: string): GithubTreeEntry["mode"] => {
  if (mode === "100755" || mode === "120000" || mode === "160000") return mode;

  return "100644";
};

const gitType = (mode: GithubTreeEntry["mode"]): GithubTreeEntry["type"] =>
  mode === "160000" ? "commit" : "blob";

interface LocalTreeEntryOptions {
  readonly match: RegExpExecArray | null;
  readonly path: string;
  readonly localPath: string;
  readonly sandbox: VercelSandboxInstance;
}

const localTreeEntry = Effect.fn("codingWorkspace.localTreeEntry")(function* (
  options: LocalTreeEntryOptions,
) {
  if (options.match === null || options.path === "") {
    return yield* new CodingCommitRejectedError({
      message: "Git reported a file entry this coding environment can't publish.",
    });
  }

  const deleted = options.match[5] === "D";
  const mode = gitMode(deleted ? (options.match[1] ?? "") : (options.match[2] ?? ""));
  const sha = deleted ? null : (options.match[4] ?? null);
  if (sha === null || gitType(mode) === "commit") {
    return { path: options.path, mode, type: gitType(mode), sha } satisfies GithubTreeEntry;
  }

  const content = yield* options.sandbox.executeCommand({
    cwd: options.localPath,
    command: `git cat-file blob ${sha} | base64`,
  });
  if (content.exitCode !== 0) {
    return yield* new CodingCommitRejectedError({
      message: "The coding environment couldn't read a file from the commit.",
    });
  }

  return {
    path: options.path,
    mode,
    type: "blob",
    sha,
    contentBase64: content.stdout.replaceAll("\n", ""),
  } satisfies GithubTreeEntry;
});

interface ChangedTreeOptions {
  readonly baseSha: string;
  readonly head: string;
  readonly localPath: string;
  readonly sandbox: VercelSandboxInstance;
}

export const changedTree = Effect.fn("codingWorkspace.changedTree")(function* (
  options: ChangedTreeOptions,
) {
  const changed = yield* options.sandbox.executeCommand({
    cwd: options.localPath,
    command: `git diff-tree --raw -z --no-renames --no-commit-id -r ${shellQuote(options.baseSha)} ${shellQuote(options.head)}`,
  });
  if (changed.exitCode !== 0) {
    return yield* new CodingCommitRejectedError({
      message: "The coding environment couldn't read the files in the commit.",
    });
  }

  const fields = changed.stdout.split("\0").filter(Boolean);
  const entries = yield* Effect.forEach(
    Array.makeBy(Math.floor(fields.length / 2), (index) => {
      const metadata = fields[index * 2] ?? "";
      const path = fields[index * 2 + 1] ?? "";
      const match = /^:(\d{6}) (\d{6}) ([0-9a-f]{40,64}) ([0-9a-f]{40,64}) ([A-Z])$/.exec(metadata);

      return { match, path };
    }),
    ({ match, path }) => localTreeEntry({ match, path, ...options }),
    { concurrency: 4 },
  );

  return entries;
});

interface PublishableCommitOptions {
  readonly sha: string;
  readonly parentSha: string;
  readonly localPath: string;
  readonly sandbox: VercelSandboxInstance;
}

const publishableCommit = Effect.fn("codingWorkspace.publishableCommit")(function* (
  options: PublishableCommitOptions,
) {
  const logged = yield* options.sandbox.executeCommand({
    cwd: options.localPath,
    command: `git log -1 --format=%an%x00%ae%x00%aI%x00%cn%x00%ce%x00%cI%x00%B ${shellQuote(options.sha)}`,
  });
  if (logged.exitCode !== 0) {
    return yield* new CodingCommitRejectedError({
      message: "The coding environment couldn't read one of the commits.",
    });
  }
  const metadata = logged.stdout.split("\0");
  if (metadata.length < 7 || metadata.slice(0, 6).some((value) => value === "")) {
    return yield* new CodingCommitRejectedError({
      message: "The coding environment couldn't read one of the commits.",
    });
  }
  const messageOutput = metadata.slice(6).join("\0");
  const message = messageOutput.endsWith("\n")
    ? messageOutput.slice(0, messageOutput.length - 1)
    : messageOutput;
  if (!CONVENTIONAL_COMMIT_PATTERN.test(message)) {
    return yield* new CodingCommitRejectedError({
      code: "INVALID_COMMIT_MESSAGE",
      message: "Every commit must start with a type and a short summary.",
    });
  }

  const entries = yield* changedTree({
    baseSha: options.parentSha,
    head: options.sha,
    localPath: options.localPath,
    sandbox: options.sandbox,
  });

  return {
    message,
    author: {
      name: metadata[0] ?? "",
      email: metadata[1] ?? "",
      date: metadata[2] ?? "",
    },
    committer: {
      name: metadata[3] ?? "",
      email: metadata[4] ?? "",
      date: metadata[5] ?? "",
    },
    entries,
  } satisfies GithubPublishCommit;
});

interface UnpublishedCommitsOptions {
  readonly publishedSha: string;
  readonly localPath: string;
  readonly sandbox: VercelSandboxInstance;
}

export const unpublishedCommits = Effect.fn("codingWorkspace.unpublishedCommits")(function* (
  options: UnpublishedCommitsOptions,
) {
  const listed = yield* options.sandbox.executeCommand({
    cwd: options.localPath,
    command: `git rev-list --reverse ${shellQuote(options.publishedSha)}..HEAD`,
  });
  if (listed.exitCode !== 0) {
    return yield* new CodingCommitRejectedError({
      message: "The coding environment couldn't list the commits that still need pushing.",
    });
  }

  const shas = listed.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const parents = Array.prepend(Array.dropRight(shas, 1), options.publishedSha);

  return yield* Effect.forEach(
    Array.zip(shas, parents),
    ([sha, parentSha]) =>
      publishableCommit({
        sha,
        parentSha,
        localPath: options.localPath,
        sandbox: options.sandbox,
      }),
    { concurrency: 1 },
  );
});
