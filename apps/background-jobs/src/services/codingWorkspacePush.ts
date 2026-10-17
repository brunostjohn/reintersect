import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import { CurrentUser, type VercelSandboxInstance } from "@reintersect/effect/services";
import { Array, Effect, Match, Option } from "effect";
import { CodingCommitRejectedError } from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import {
  captureBranchPushed,
  captureBranchPushRefused,
  pushRefusalReason,
} from "./codingWorkspacePushAnalytics";
import { movedBranchError, pushDecision } from "./codingWorkspacePushChecks";
import { publishCommits } from "./codingWorkspacePushCommits";
import {
  isAncestor,
  presentCommits,
  readHead,
  recordRemoteHead,
  trackBranch,
} from "./codingWorkspacePushGit";

type PushableRepository = Pick<
  MemberAgentConversationCodingRepository,
  "githubRepositoryId" | "localPath" | "branchName" | "branchHanded" | "publishedHeadSha"
> & { readonly baseSha: string };

export interface PushClaimedBranchOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repo: PushableRepository;
  readonly defaultHeadSha: string;
  readonly base: Option.Option<string>;
  readonly autoPublished: boolean;
}

const pushBranch = Effect.fn("codingWorkspace.pushBranch")(function* (
  options: PushClaimedBranchOptions,
  branch: string,
) {
  const github = yield* GithubCoding;
  const { orgId } = yield* CurrentUser;

  const target = yield* github.pushTarget({
    orgId,
    repositoryId: options.repo.githubRepositoryId,
    branch,
    handed: options.repo.branchHanded,
    base: options.base,
  });
  const local = { sandbox: options.sandbox, localPath: options.repo.localPath };
  const head = yield* readHead(local);

  yield* trackBranch(local, branch);

  const present = yield* presentCommits(local, [
    options.repo.baseSha,
    options.defaultHeadSha,
    ...Option.toArray(target.baseHead),
    ...Option.toArray(target.remoteHead),
  ]);
  const remoteHeadPresent = Option.filter(target.remoteHead, (sha) => Array.contains(present, sha));

  yield* recordRemoteHead(local, { branch, sha: remoteHeadPresent }).pipe(
    Effect.when(() => Option.isNone(target.remoteHead) || Option.isSome(remoteHeadPresent)),
  );

  const remoteHeadIsAncestor = yield* Option.match(remoteHeadPresent, {
    onNone: () => Effect.succeed(false),
    onSome: (ancestor) => isAncestor(local, { ancestor, descendant: head }),
  });
  const decision = pushDecision({
    head,
    remoteHead: target.remoteHead,
    remoteHeadIsAncestor,
    publishedHeadSha: options.repo.publishedHeadSha,
  });

  yield* Effect.annotateCurrentSpan({ "coding.push.decision": decision._tag });

  return yield* Match.valueTags(decision, {
    UpToDate: () =>
      Effect.succeed({
        branch,
        headSha: head,
        pushed: false,
        adopted: head !== options.repo.publishedHeadSha,
        created: false,
        forced: false,
        workflows: false,
        commits: [],
      }),
    Moved: ({ remoteHead }) => Effect.fail(movedBranchError({ branch, remoteHead })),
    Push: ({ expected, adopted }) =>
      publishCommits({
        local,
        target,
        repo: options.repo,
        defaultHeadSha: options.defaultHeadSha,
        present,
        remoteHead: remoteHeadPresent,
        branch,
        head,
        expected,
        adopted,
      }).pipe(
        Effect.map((pushed) => ({
          ...pushed,
          created: expected === "",
          forced: expected !== "" && !remoteHeadIsAncestor,
        })),
      ),
  });
});

export const pushClaimedBranch = Effect.fn("codingWorkspace.pushClaimedBranch")(function* (
  options: PushClaimedBranchOptions,
) {
  const branch = options.repo.branchName;
  if (branch === null) {
    return yield* new CodingCommitRejectedError({
      message: "This repository has no branch for the current task.",
    });
  }

  const reported = {
    repository_id: options.repo.githubRepositoryId,
    auto_published: options.autoPublished,
    initial_commit: false,
  };

  return yield* pushBranch(options, branch).pipe(
    Effect.tap((outcome) =>
      captureBranchPushed({
        ...reported,
        outcome: outcome.pushed ? "pushed" : "up_to_date",
        adopted: outcome.adopted,
        created: outcome.created,
        forced: outcome.forced,
        handed: options.repo.branchHanded,
        workflows: outcome.workflows,
        commits_pushed: outcome.commits.length,
      }),
    ),
    Effect.tapError((error) =>
      captureBranchPushRefused({ ...reported, reason: pushRefusalReason(error) }),
    ),
  );
});
