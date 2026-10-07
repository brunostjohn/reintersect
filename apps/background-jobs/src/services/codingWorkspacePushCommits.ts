import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { RepositorySummary } from "#ai/tools/coding/schemas";
import type { PushRepository } from "./codingWorkspacePushTypes";
import { Array, Effect, HashSet, Option } from "effect";
import { CodingCommitRejectedError } from "#ai/tools/coding/errors";
import { resolveCommitAttribution } from "./codingCommitAttribution";
import { assertAttributed, authoredByMember } from "./codingWorkspacePushChecks";
import { pushWithCredential } from "./codingWorkspacePushCredential";
import {
  addedFiles,
  newCommits,
  presentCommits,
  recordRemoteHead,
  touchesWorkflows,
} from "./codingWorkspacePushGit";
import { carriedCommits } from "./codingWorkspacePushPatches";
import { fetchCommitsWithReadCredential } from "./codingWorkspaceReadCredential";
import { assertNoSecretPaths } from "./codingWorkspaceStaging";

interface PushTarget {
  readonly repository: RepositorySummary;
  readonly installationId: string;
  readonly baseHead: Option.Option<string>;
}

type PushedRepository = Pick<MemberAgentConversationCodingRepository, "baseSha" | "branchHanded">;

interface KnownCommitsOptions {
  readonly local: PushRepository;
  readonly target: PushTarget;
  readonly bases: ReadonlyArray<string>;
  readonly present: ReadonlyArray<string>;
}

const knownCommits = Effect.fn("codingWorkspace.knownPushCommits")(function* ({
  local,
  target,
  bases,
  present,
}: KnownCommitsOptions) {
  const missing = Array.difference(bases, present);
  if (Array.isEmptyReadonlyArray(missing)) return present;

  yield* fetchCommitsWithReadCredential({
    sandbox: local.sandbox,
    localPath: local.localPath,
    credential: {
      installationId: target.installationId,
      repositoryId: target.repository.repositoryId,
    },
    fullName: target.repository.fullName,
    commits: missing,
  }).pipe(
    Effect.catchTags({
      CodingGithubUnavailableError: (error) =>
        Effect.logWarning("Could not fetch the branch heads GitHub reported", {
          message: error.message,
        }),
      CodingEnvironmentUnavailableError: (error) =>
        Effect.logWarning("Could not fetch the branch heads GitHub reported", {
          message: error.message,
        }),
    }),
  );

  return yield* presentCommits(local, [...present, ...missing]);
});

interface PublishCommitsOptions {
  readonly local: PushRepository;
  readonly target: PushTarget;
  readonly repo: PushedRepository;
  readonly defaultHeadSha: string;
  readonly present: ReadonlyArray<string>;
  readonly remoteHead: Option.Option<string>;
  readonly branch: string;
  readonly head: string;
  readonly expected: string;
  readonly adopted: boolean;
}

export const publishCommits = Effect.fn("codingWorkspace.publishCommits")(function* (
  options: PublishCommitsOptions,
) {
  const bases = [...Option.toArray(options.target.baseHead), options.defaultHeadSha];
  const known = yield* knownCommits({ ...options, bases });
  const handedTip = options.repo.branchHanded ? [options.repo.baseSha] : [];
  const commits = yield* newCommits(options.local, { head: options.head, exclusions: known });
  if (options.expected === "" && Array.isEmptyReadonlyArray(commits)) {
    return yield* new CodingCommitRejectedError({
      message: "Commit the repository changes before pushing the branch for this task.",
    });
  }

  const resolved = yield* resolveCommitAttribution;
  const attribution = {
    agent: resolved.committer,
    participants: [resolved.author, ...resolved.coAuthors],
  };
  const carried = yield* carriedCommits(options.local, {
    candidates: Array.filterMap(commits, (commit) =>
      authoredByMember(commit, attribution) ? Option.none() : Option.some(commit.sha),
    ),
    upstream: Array.intersection(known, [...Option.toArray(options.remoteHead), ...handedTip]),
    boundary: Array.difference(
      Array.intersection(known, [...bases, options.repo.baseSha]),
      handedTip,
    ),
  });

  yield* assertAttributed({ commits, attribution, carried });

  const added = yield* addedFiles(options.local, { head: options.head, exclusions: known });

  yield* assertNoSecretPaths(
    Array.filterMap(added, ({ sha, path }) =>
      HashSet.has(carried, sha) ? Option.none() : Option.some(path),
    ),
  );

  const anchor = Array.findFirst(bases, (sha) => Array.contains(known, sha)).pipe(
    Option.getOrElse(() => options.repo.baseSha),
  );
  const workflows = yield* touchesWorkflows(options.local, {
    head: options.head,
    exclusions: known,
    range: Option.match(options.remoteHead, {
      onNone: () => [`${anchor}...${options.head}`],
      onSome: (remote) => [remote, options.head],
    }),
  });

  yield* Effect.annotateCurrentSpan({ "coding.push.commits": commits.length });
  yield* pushWithCredential({
    repository: options.local,
    fullName: options.target.repository.fullName,
    installationId: options.target.installationId,
    repositoryId: options.target.repository.repositoryId,
    branch: options.branch,
    source: options.head,
    expected: options.expected,
    workflows,
  });
  yield* recordRemoteHead(options.local, {
    branch: options.branch,
    sha: Option.some(options.head),
  });

  return {
    branch: options.branch,
    headSha: options.head,
    pushed: true,
    adopted: options.adopted,
    workflows,
    commits,
  };
});
