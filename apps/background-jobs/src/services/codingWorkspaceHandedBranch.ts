import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { HandedBranch } from "./codingWorkspaceTypes";
import type { HandedBranchTarget } from "./githubCodingBranches";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import {
  type CheckoutHandedBranchOptions,
  checkoutHandedBranch,
} from "./codingWorkspaceHandedCheckout";
import { assertHandedByMember } from "./codingWorkspaceHandedNaming";
import { storedPullRequestState } from "./codingWorkspaceHelpers";
import { publicationState } from "./codingWorkspacePublicationState";
import { GithubCoding } from "./githubCoding";
import { pullRequestState } from "./githubCodingPullRequestSchemas";

const PULL_REQUEST_NUMBER = /^#?(\d{1,9})$/u;
const PULL_REQUEST_URL =
  /^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d{1,9})(?:[/?#].*)?$/iu;

interface HandedTargetInput {
  readonly fullName: string;
  readonly continueBranch?: string;
  readonly pullRequest?: string;
}

const pullRequestNumber = (fullName: string, value: string) => {
  const numbered = PULL_REQUEST_NUMBER.exec(value.trim());
  if (numbered !== null) return Option.some(Number(numbered[1]));

  const linked = PULL_REQUEST_URL.exec(value.trim());
  if (linked === null) return Option.none<number>();

  return `${linked[1]}/${linked[2]}`.toLowerCase() === fullName.toLowerCase()
    ? Option.some(Number(linked[3]))
    : Option.none<number>();
};

const unreadablePullRequest = (fullName: string) =>
  new CodingActionableError({
    code: "BRANCH_REJECTED",
    message: `pullRequest must be a pull request number or a GitHub link to a pull request in ${fullName}.`,
    suggestedRecovery: "Pass the number, like 1940, or the pull request URL from this repository.",
  });

export const handedTarget = Effect.fn("codingWorkspace.handedTarget")(function* ({
  fullName,
  continueBranch,
  pullRequest,
}: HandedTargetInput) {
  if (continueBranch !== undefined && pullRequest !== undefined) {
    return yield* new CodingActionableError({
      code: "BRANCH_REJECTED",
      message: "Pass continueBranch or pullRequest, not both.",
      suggestedRecovery: "Keep only the one the person asked you to continue.",
    });
  }
  if (continueBranch !== undefined) {
    return Option.some<HandedBranchTarget>({ _tag: "Branch", branch: continueBranch });
  }
  if (pullRequest === undefined) return Option.none<HandedBranchTarget>();

  const number = yield* Option.match(pullRequestNumber(fullName, pullRequest), {
    onNone: () => Effect.fail(unreadablePullRequest(fullName)),
    onSome: Effect.succeed,
  });

  return Option.some<HandedBranchTarget>({ _tag: "PullRequest", number });
});

const claimFields = ({ branch, tip, pullRequest }: HandedBranch) => ({
  branchName: branch,
  branchHanded: true,
  baseSha: tip,
  publishedHeadSha: tip,
  publishedSourceHeadSha: tip,
  pullRequestNumber: Option.getOrNull(Option.map(pullRequest, ({ number }) => number)),
  pullRequestUrl: Option.getOrNull(Option.map(pullRequest, ({ html_url }) => html_url)),
  pullRequestState: Option.getOrNull(
    Option.map(pullRequest, ({ draft, state, merged }) =>
      storedPullRequestState({ draft, state: pullRequestState(merged, state) }),
    ),
  ),
});

interface ClaimHandedBranchOptions extends CheckoutHandedBranchOptions {
  readonly bypassCache: boolean;
  readonly sandboxId: string;
}

export const claimHandedBranch = Effect.fn("codingWorkspace.claimHandedBranch")(function* (
  options: ClaimHandedBranchOptions,
) {
  const db = yield* PrismaService;

  yield* checkoutHandedBranch(options);

  return yield* db.memberAgentConversationCodingRepository.create({
    data: {
      sandboxId: options.sandboxId,
      cacheBypassed: options.bypassCache,
      githubInstallationId: options.access.installationId,
      githubRepositoryId: options.access.repository.repositoryId,
      owner: options.access.repository.owner,
      name: options.access.repository.name,
      localPath: options.localPath,
      defaultBranch: options.access.repository.defaultBranch,
      ...claimFields(options.handed),
    },
  });
});

interface SwitchToHandedBranchOptions extends CheckoutHandedBranchOptions {
  readonly existing: MemberAgentConversationCodingRepository;
}

export const switchToHandedBranch = Effect.fn("codingWorkspace.switchToHandedBranch")(function* (
  options: SwitchToHandedBranchOptions,
) {
  const db = yield* PrismaService;

  const { current } = yield* publicationState({ sandbox: options.wrapper, repo: options.existing });
  if (!current) {
    return yield* new CodingActionableError({
      code: "BRANCH_REJECTED",
      message: `${options.existing.branchName ?? "The current branch"} has work that isn't published yet.`,
      suggestedRecovery:
        "Commit and submit it with SubmitDraftPullRequest, or ask the person whether to drop it, before continuing another branch.",
    });
  }

  yield* checkoutHandedBranch(options);

  return yield* db.memberAgentConversationCodingRepository.update({
    where: { id: options.existing.id },
    data: { ...claimFields(options.handed), configurationOfferedAt: null },
  });
});

export const missingBranchChoice = new CodingActionableError({
  code: "BRANCH_REJECTED",
  message: "OpenRepository needs a new branchName, or a branch or pull request to continue.",
  suggestedRecovery:
    "Pass branchName for new work. Pass continueBranch or pullRequest only when the person asked you to continue that branch.",
});

export const continuedField = (repository: MemberAgentConversationCodingRepository) =>
  repository.branchHanded && repository.branchName !== null
    ? {
        continued: {
          branch: repository.branchName,
          pullRequestNumber: repository.pullRequestNumber ?? undefined,
          pullRequestUrl: repository.pullRequestUrl ?? undefined,
        },
      }
    : {};

interface HandedRequest {
  readonly continueBranch?: string;
  readonly pullRequest?: string;
}

interface ContinueOpenRepositoryOptions extends HandedRequest {
  readonly existing: MemberAgentConversationCodingRepository;
  readonly wrapper: VercelSandboxInstance;
}

export const continueOpenRepository = Effect.fn("codingWorkspace.continueOpenRepository")(
  function* ({ existing, wrapper, ...request }: ContinueOpenRepositoryOptions) {
    const github = yield* GithubCoding;
    const { orgId } = yield* CurrentUser;

    const fullName = `${existing.owner}/${existing.name}`;
    const target = yield* handedTarget({ fullName, ...request });
    if (Option.isNone(target)) return existing;

    const { access, ...handed } = yield* github.handedBranch({
      orgId,
      repositoryId: existing.githubRepositoryId,
      target: target.value,
    });
    if (handed.branch === existing.branchName) return existing;

    yield* assertHandedByMember({ fullName: access.repository.fullName, handed });

    return yield* switchToHandedBranch({
      access,
      handed,
      existing,
      localPath: existing.localPath,
      wrapper,
    });
  },
);

interface ResolveRepositoryClaimOptions extends HandedRequest {
  readonly repositoryId: string;
}

export const resolveRepositoryClaim = Effect.fn("codingWorkspace.resolveRepositoryClaim")(
  function* ({ repositoryId, ...request }: ResolveRepositoryClaimOptions) {
    const github = yield* GithubCoding;
    const { orgId } = yield* CurrentUser;

    const accessed = yield* github.accessRepository({ orgId, repositoryId });
    const target = yield* handedTarget({ fullName: accessed.repository.fullName, ...request });
    if (Option.isNone(target)) return { access: accessed, handed: Option.none<HandedBranch>() };

    const { access, ...handed } = yield* github.handedBranch({
      orgId,
      repositoryId,
      target: target.value,
    });

    yield* assertHandedByMember({ fullName: access.repository.fullName, handed });

    return { access, handed: Option.some<HandedBranch>(handed) };
  },
);
