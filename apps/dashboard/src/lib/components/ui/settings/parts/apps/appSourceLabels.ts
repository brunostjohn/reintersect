import type {
  AppSourceGithubReason,
  AppSourceGithubUnavailable,
  AppSourceMoveSnapshot,
  AppSourceMoveState,
  AppSourceRepository,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { formatAppDateTime, shortSha } from "./appLabels";

const GITHUB_ORIGIN = "https://github.com";

export const GITHUB_REASON_LINES = {
  "not-configured": () => m.apps_source_reason_not_configured(),
  "not-connected": () => m.apps_source_reason_not_connected(),
  "not-organization": () => m.apps_source_reason_not_organization(),
  "other-organization": () => m.apps_source_reason_other_organization(),
  "app-not-installed": () => m.apps_source_reason_app_not_installed(),
  suspended: () => m.apps_source_reason_suspended(),
  "missing-permission": () => m.apps_source_reason_missing_permission(),
  "selected-repositories": () => m.apps_source_reason_selected_repositories(),
  unavailable: () => m.apps_source_reason_unavailable(),
} as const satisfies Record<AppSourceGithubReason, () => string>;

export const GITHUB_FIX_LABELS = {
  "not-configured": () => m.apps_source_fix_review(),
  "not-connected": () => m.apps_source_fix_review(),
  "not-organization": () => m.apps_source_fix_review(),
  "other-organization": () => m.apps_source_fix_review(),
  "app-not-installed": () => m.apps_source_fix_install(),
  suspended: () => m.apps_source_fix_review(),
  "missing-permission": () => m.apps_source_fix_review(),
  "selected-repositories": () => m.apps_source_fix_allow_all(),
  unavailable: () => m.apps_source_fix_review(),
} as const satisfies Record<AppSourceGithubReason, () => string>;

interface GithubReasonLineOptions {
  readonly reason: AppSourceGithubReason;
  readonly canConnect: boolean;
}

export const githubReasonLine = ({ reason, canConnect }: GithubReasonLineOptions) =>
  reason === "not-connected" && !canConnect
    ? m.apps_source_reason_not_connected_member()
    : GITHUB_REASON_LINES[reason]();

interface GithubFixAvailableOptions {
  readonly target: AppSourceGithubUnavailable;
  readonly canConnect: boolean;
}

export const githubFixAvailable = ({ target, canConnect }: GithubFixAvailableOptions) =>
  target.url !== null ||
  target.reason === "unavailable" ||
  (target.reason === "not-connected" && canConnect);

export const sourceSavedLine = (repository: AppSourceRepository) =>
  repository.headSha == null || repository.lastPushedAt == null
    ? m.apps_source_not_saved({ branch: repository.defaultBranch })
    : m.apps_source_saved({
        branch: repository.defaultBranch,
        time: formatAppDateTime(repository.lastPushedAt),
        sha: shortSha(repository.headSha),
      });

export const githubRepositoryUrl = (owner: string, name: string) =>
  `${GITHUB_ORIGIN}/${owner}/${name}`;

export const sourceMoveState = (repository: AppSourceRepository): AppSourceMoveState => {
  if (repository.status === "Moving" || repository.movedTo?.status === "Moving") return "moving";

  return repository.movedTo?.status === "Retired" ? "failed" : "idle";
};

export const moveSnapshotOf = (repository: AppSourceRepository) => ({
  state: sourceMoveState(repository),
  targetId: repository.movedTo?.id ?? null,
  retiredAt: repository.movedTo?.retiredAt ?? null,
});

export const sameMoveSnapshot = (left: AppSourceMoveSnapshot, right: AppSourceMoveSnapshot) =>
  left.state === right.state &&
  left.targetId === right.targetId &&
  left.retiredAt === right.retiredAt;
