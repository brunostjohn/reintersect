import type {
  PushAttribution,
  PushDecision,
  PushDecisionInput,
  PushedCommit,
  PushIdentity,
} from "./codingWorkspacePushTypes";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Effect, HashSet, Option } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { coAuthorTrailer } from "./codingCommitAttribution";

const LISTED_PROBLEM_LIMIT = 10;
const SHORT_SHA_LENGTH = 12;

const ATTRIBUTION_RECOVERY =
  "Each commit that isn't on GitHub yet needs a member of this conversation as its author, the Reintersect Agent as its committer, and a Co-authored-by trailer for the Reintersect Agent. A commit someone else wrote may keep its author when it carries the same change as a commit already on the branch on GitHub, for example after a rebase. If a listed commit is your own, recreate it with CommitChanges, then submit. Never change the author of a commit someone else wrote: if one is listed, tell the person what the check reported and ask how to continue.";

export const pushDecision = ({
  head,
  remoteHead,
  remoteHeadIsAncestor,
  publishedHeadSha,
}: PushDecisionInput) =>
  Option.match(remoteHead, {
    onNone: (): PushDecision => ({ _tag: "Push", expected: "", adopted: false }),
    onSome: (remote): PushDecision => {
      if (remote === head) return { _tag: "UpToDate" };
      if (remote === publishedHeadSha) return { _tag: "Push", expected: remote, adopted: false };
      if (remoteHeadIsAncestor) return { _tag: "Push", expected: remote, adopted: true };

      return { _tag: "Moved", remoteHead: remote };
    },
  });

const sameEmail = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();

const identityLabel = ({ name, email }: PushIdentity) => `${name} <${email}>`;

export const authoredByMember = (commit: PushedCommit, { participants, agent }: PushAttribution) =>
  Array.some(
    participants,
    ({ email }) => !sameEmail(email, agent.email) && sameEmail(email, commit.author.email),
  );

interface CommitProblemsOptions {
  readonly attribution: PushAttribution;
  readonly carried: boolean;
}

const commitProblems = (commit: PushedCommit, { attribution, carried }: CommitProblemsOptions) => {
  const { agent } = attribution;
  const trailers = commit.message.split("\n").map((line) => line.trim());

  return Array.filterMap(
    [
      {
        passed: carried || authoredByMember(commit, attribution),
        reason: `the author is ${identityLabel(commit.author)}, not a member of this conversation`,
      },
      {
        passed: sameEmail(commit.committer.email, agent.email),
        reason: `the committer is ${identityLabel(commit.committer)}, not ${agent.name}`,
      },
      {
        passed: Array.contains(trailers, coAuthorTrailer(agent)),
        reason: `it has no "${coAuthorTrailer(agent)}" trailer`,
      },
    ],
    ({ passed, reason }) => (passed ? Option.none() : Option.some(reason)),
  );
};

const commitSubject = ({ message }: PushedCommit) => message.split("\n", 1)[0] ?? "";

interface AssertAttributedOptions {
  readonly commits: ReadonlyArray<PushedCommit>;
  readonly attribution: PushAttribution;
  readonly carried: HashSet.HashSet<string>;
}

export const assertAttributed = Effect.fn("codingWorkspace.assertPushAttributed")(function* ({
  commits,
  attribution,
  carried,
}: AssertAttributedOptions) {
  const problems = Array.filterMap(commits, (commit) => {
    const reasons = commitProblems(commit, {
      attribution,
      carried: HashSet.has(carried, commit.sha),
    });

    return Array.isEmptyReadonlyArray(reasons)
      ? Option.none()
      : Option.some(
          `${commit.sha.slice(0, SHORT_SHA_LENGTH)} "${commitSubject(commit)}": ${reasons.join("; ")}`,
        );
  });
  if (Array.isEmptyReadonlyArray(problems)) return;

  const unlisted = problems.length - LISTED_PROBLEM_LIMIT;

  return yield* new CodingActionableError({
    code: "COMMIT_ATTRIBUTION_MISSING",
    message:
      problems.length === 1
        ? "A commit on this branch isn't attributed the way Reintersect publishes work."
        : `${problems.length} commits on this branch aren't attributed the way Reintersect publishes work.`,
    context: redactSecrets(
      [
        ...Array.take(problems, LISTED_PROBLEM_LIMIT),
        ...(unlisted > 0 ? [`${unlisted} more commits have the same problem.`] : []),
      ].join("\n"),
    ),
    suggestedRecovery: ATTRIBUTION_RECOVERY,
  });
});

interface MovedBranchOptions {
  readonly branch: string;
  readonly remoteHead: string;
}

export const movedBranchError = ({ branch, remoteHead }: MovedBranchOptions) =>
  new CodingActionableError({
    code: "BRANCH_MOVED",
    message: `Someone else pushed to ${branch} on GitHub since Reintersect last published it, and this branch doesn't build on their commits.`,
    context: `GitHub has ${remoteHead.slice(0, SHORT_SHA_LENGTH)} at the tip of ${branch}.`,
    suggestedRecovery: `Run git fetch origin, then rebase onto or merge origin/${branch}, and submit again.`,
  });
