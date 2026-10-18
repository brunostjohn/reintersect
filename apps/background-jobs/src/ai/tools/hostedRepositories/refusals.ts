import type {
  HostedRepositoryRefusal,
  HostedRepositoryRefusalReason,
} from "@reintersect/database/agentTranscript";
import {
  CodeStorageError,
  GithubRepositoriesAppNotConfiguredError,
  GithubRepositoriesAppNotInstalledError,
  GithubRepositoriesAppPermissionMissingError,
  GithubRepositoriesAppRequestError,
  GithubRepositoriesAppSuspendedError,
  HostedRepositoryForbiddenError,
  HostedRepositoryGithubUnavailableError,
  HostedRepositoryNameTakenError,
  HostedRepositoryNotFoundError,
  HostedRepositoryProviderUnavailableError,
} from "@reintersect/effect/services";
import { Effect, Match, Option, Schema } from "effect";
import { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import {
  HostedRepositoryCheckoutRefusedError,
  HostedRepositoryGitError,
  HostedRepositoryPushRefusedError,
  HostedRepositoryPushRejectedError,
  HostedRepositoryRulesUnavailableError,
} from "#hostedRepositories/index";
import { HOSTED_REFUSAL_DETAIL_LIMIT } from "./constants";

const RECOVERY = {
  "not-found": "Call ListHostedRepositories to find the right repositoryId.",
  forbidden:
    "Only workspace admins, the repository's creator and the linked app's owner can use it. Tell the member and stop.",
  "invalid-path": "Pass an absolute folder path inside /reintersect/sandbox.",
  "checkout-mismatch":
    "Use the folder CloneHostedRepository made for this repository, or clone it into a new folder.",
  "repository-moved":
    "The repository moved to GitHub. Clone the repositoryId in this answer into a new folder with CloneHostedRepository, copy your changes over and push there.",
  "repository-moving":
    "The repository is moving to GitHub. Wait a minute, call ListHostedRepositories and use the repository it lists.",
  "repository-retired":
    "This repository no longer exists. Call ListHostedRepositories to find the current one.",
  "branch-moved":
    "Someone pushed first. Call PullHostedRepository; if it answers diverged, rebase your commits onto origin/<branch> in the clone, then push again.",
  "branch-missing":
    "The remote's default branch was deleted, so nothing was pushed. Tell the member instead of recreating it.",
  "not-empty":
    "The remote already has branches. Clone it with CloneHostedRepository, move your changes into that clone and push from there.",
  "protected-branch":
    "A branch rule on GitHub rejects direct pushes. Open the repository with OpenRepository and submit the change as a pull request.",
  "workflows-permission":
    "GitHub refused the changes under .github/workflows. Open the repository with OpenRepository and submit the change as a pull request. A GitHub organization owner can also approve the Reintersect Repositories app's Workflows permission, after which direct pushes work again.",
  "push-rejected": "Read the detail, fix what it reports, then push again.",
  "no-commits": "Put the project's files in the folder first, then try again.",
  "secret-files":
    "Delete those files, or add them to .gitignore if they only belong in the sandbox, then try again.",
  "app-not-found":
    "Use the app id from `version.appId` in the JSON that `reintersect deploy --preview --json` printed.",
  "app-forbidden":
    "Only the app's owner or a workspace admin can keep its source in a repository. Tell the member.",
  "app-already-linked":
    "The app already has a repository, the repositoryId in this answer. Clone it with CloneHostedRepository and push there instead of creating another one.",
  "wrong-kind": "Only an AppSource repository can keep an app's source.",
  "repository-linked":
    "That repository already keeps another app's source. Create a new one for this app with CreateHostedRepository.",
  "provider-unavailable":
    "Try again in a minute. If it keeps failing, tell the member the code couldn't be saved yet.",
  "storage-unavailable":
    "Reintersect can't keep repositories for this workspace, so nothing was created. Tell the member, and create it on GitHub (leave provider out) only if they agree.",
  "name-taken": "Pass a different name.",
  "git-failed": "Read the detail, fix the folder, then try again.",
  "sandbox-unavailable":
    "Try again. If it keeps failing, tell the member the sandbox needs a restart.",
} satisfies Record<HostedRepositoryRefusalReason, string>;

interface HostedRefusalOptions {
  readonly reason: HostedRepositoryRefusalReason;
  readonly message: string;
  readonly repositoryId?: string;
  readonly detail?: string;
}

export const hostedRefusal = ({
  reason,
  message,
  repositoryId,
  detail,
}: HostedRefusalOptions): HostedRepositoryRefusal => ({
  status: "refused",
  reason,
  message,
  recovery: RECOVERY[reason],
  ...(repositoryId === undefined ? {} : { repositoryId }),
  ...(detail === undefined || detail.length === 0
    ? {}
    : { detail: detail.slice(-HOSTED_REFUSAL_DETAIL_LIMIT) }),
});

const PUSH_REFUSALS = {
  inactive: "repository-moving",
  "not-empty": "not-empty",
  "branch-missing": "branch-missing",
  "no-commits": "no-commits",
} as const satisfies Record<
  HostedRepositoryPushRefusedError["reason"],
  HostedRepositoryRefusalReason
>;

const PUSH_REJECTIONS = {
  moved: "branch-moved",
  "protected-branch": "protected-branch",
  "workflows-permission": "workflows-permission",
  rejected: "push-rejected",
} as const satisfies Record<
  HostedRepositoryPushRejectedError["reason"],
  HostedRepositoryRefusalReason
>;

const CHECKOUT_REFUSALS = {
  "missing-folder": "invalid-path",
  "checkout-mismatch": "checkout-mismatch",
  "secret-files": "secret-files",
} as const satisfies Record<
  HostedRepositoryCheckoutRefusedError["reason"],
  HostedRepositoryRefusalReason
>;

const ProviderOutage = Schema.Union(
  HostedRepositoryProviderUnavailableError,
  HostedRepositoryGithubUnavailableError,
  CodeStorageError,
  GithubRepositoriesAppNotConfiguredError,
  GithubRepositoriesAppNotInstalledError,
  GithubRepositoriesAppSuspendedError,
  GithubRepositoriesAppPermissionMissingError,
  GithubRepositoriesAppRequestError,
);

export const hostedRefusalOf = (error: unknown) =>
  Match.value(error).pipe(
    Match.when(Schema.is(HostedRepositoryNotFoundError), ({ message }) =>
      hostedRefusal({ reason: "not-found", message }),
    ),
    Match.when(Schema.is(HostedRepositoryForbiddenError), ({ message }) =>
      hostedRefusal({ reason: "forbidden", message }),
    ),
    Match.when(Schema.is(HostedRepositoryNameTakenError), ({ message }) =>
      hostedRefusal({ reason: "name-taken", message }),
    ),
    Match.when(Schema.is(HostedRepositoryPushRefusedError), ({ reason, message }) =>
      hostedRefusal({ reason: PUSH_REFUSALS[reason], message }),
    ),
    Match.when(Schema.is(HostedRepositoryPushRejectedError), ({ reason, message, output }) =>
      hostedRefusal({ reason: PUSH_REJECTIONS[reason], message, detail: output }),
    ),
    Match.when(Schema.is(HostedRepositoryCheckoutRefusedError), ({ reason, message }) =>
      hostedRefusal({ reason: CHECKOUT_REFUSALS[reason], message }),
    ),
    Match.when(Schema.is(HostedRepositoryGitError), ({ message, output }) =>
      hostedRefusal({ reason: "git-failed", message, detail: output }),
    ),
    Match.when(Schema.is(HostedRepositoryRulesUnavailableError), ({ message }) =>
      hostedRefusal({ reason: "sandbox-unavailable", message }),
    ),
    Match.when(Schema.is(CodingEnvironmentUnavailableError), ({ message }) =>
      hostedRefusal({ reason: "sandbox-unavailable", message }),
    ),
    Match.when(Schema.is(ProviderOutage), () =>
      hostedRefusal({
        reason: "provider-unavailable",
        message: "The repository host didn't answer",
      }),
    ),
    Match.option,
  );

export const withHostedRefusals = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.catchAll((error) =>
      Option.match(hostedRefusalOf(error), {
        onNone: () => Effect.fail(error),
        onSome: (refusal) => Effect.succeed<A | HostedRepositoryRefusal>(refusal),
      }),
    ),
  );
