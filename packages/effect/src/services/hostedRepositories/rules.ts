import type { GithubRepositoryUnavailableReason } from "./errors";
import type {
  GithubRepositoryTarget,
  HostedRepositoryRecord,
  PlanHostedPushOptions,
} from "./types";
import { Array, Either, Option } from "effect";
import { isAdminRole } from "#services/apps/registry/adminRoles";
import { HostedPushPlan, HostedRepositoryProviderChoice } from "./model";

interface ChooseHostedRepositoryProviderOptions {
  readonly github: Option.Option<
    Either.Either<GithubRepositoryTarget, GithubRepositoryUnavailableReason>
  >;
  readonly codeStorageAvailable: boolean;
}

export const chooseHostedRepositoryProvider = ({
  github,
  codeStorageAvailable,
}: ChooseHostedRepositoryProviderOptions) => {
  const target = Option.flatMap(github, Either.getRight);
  const githubUnavailableReason = Option.flatMap(github, Either.getLeft);

  if (Option.isSome(target)) {
    return HostedRepositoryProviderChoice.GitHub({ target: target.value });
  }
  if (codeStorageAvailable) {
    return HostedRepositoryProviderChoice.CodeStorage({ githubUnavailableReason });
  }

  return HostedRepositoryProviderChoice.Unavailable({ githubUnavailableReason });
};

interface MayUseHostedRepositoryOptions {
  readonly repository: HostedRepositoryRecord;
  readonly memberId: string;
  readonly role: string;
}

export const mayUseHostedRepository = ({
  repository,
  memberId,
  role,
}: MayUseHostedRepositoryOptions) =>
  isAdminRole(role) ||
  Option.contains(repository.createdByMemberId, memberId) ||
  Option.exists(repository.linkedApp, ({ ownerMemberId }) =>
    Option.contains(ownerMemberId, memberId),
  );

export const planHostedPush = ({ repository, remoteHeads }: PlanHostedPushOptions) => {
  const branch = repository.defaultBranch;
  const defaultHead = Array.findFirst(remoteHeads, ({ ref }) => ref === `refs/heads/${branch}`);

  if (repository.status !== "Active") return HostedPushPlan.Refused({ reason: "inactive" });
  if (Option.isSome(defaultHead)) {
    return HostedPushPlan.FastForward({ branch, remoteHead: defaultHead.value.sha });
  }
  if (Option.isSome(repository.headSha)) {
    return HostedPushPlan.Refused({ reason: "branch-missing" });
  }
  if (Array.isNonEmptyReadonlyArray(remoteHeads)) {
    return HostedPushPlan.Refused({ reason: "not-empty" });
  }

  return HostedPushPlan.Bootstrap({ branch });
};
