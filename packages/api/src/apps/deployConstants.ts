export const REINTERSECT_APP_GITHUB_PRODUCTION_EVENTS = ["push", "workflow_dispatch"] as const;

export const REINTERSECT_APP_GITHUB_PULL_REQUEST_EVENTS = [
  "pull_request",
  "pull_request_target",
] as const;

export const REINTERSECT_APP_GITHUB_PULL_REQUEST_REF_PREFIX = "refs/pull/";

export const REINTERSECT_APP_GITHUB_BRANCH_REF_PREFIX = "refs/heads/";

export const REINTERSECT_APP_GITHUB_TAG_REF_PREFIX = "refs/tags/";

export const REINTERSECT_APP_RECONSENT_NOTE =
  "Some installs stay on the previous version until a workspace admin approves the new access.";
