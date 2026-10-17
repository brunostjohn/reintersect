import { SANDBOX_WORKSPACE_DIR } from "#services/codingWorkspaceTypes";

export const HOSTED_REPOSITORY_TOOL_NAMES = [
  "ListHostedRepositories",
  "CreateHostedRepository",
  "CloneHostedRepository",
  "PullHostedRepository",
  "PushHostedRepository",
] as const;

export const HOSTED_REPOSITORY_LIST_LIMIT = 50;

export const HOSTED_APP_SOURCE_DIRECTORY = `${SANDBOX_WORKSPACE_DIR}/reintersect-apps`;

export const HOSTED_REPOSITORY_DIRECTORY = `${SANDBOX_WORKSPACE_DIR}/hosted-repositories`;

export const HOSTED_INITIAL_COMMIT_MESSAGE = "Initial commit";

export const HOSTED_COMMIT_MESSAGE = "Save changes";

export const HOSTED_REFUSAL_DETAIL_LIMIT = 1500;

export const HOSTED_NEW_REPOSITORY = "new";

export const HOSTED_LATER_PUSHES =
  "Push later changes with PushHostedRepository: each push commits what changed and fast-forwards the default branch. It never forces.";

export const HOSTED_STORED_BY_REINTERSECT =
  "Reintersect stores this repository, so it has no page to link to. Tell the member that Reintersect stores it and that they can download it or move it to GitHub from the app's settings.";

export const HOSTED_SETUP_SKIPPED =
  "This repository has no reintersect.toml, so nothing was installed. Install its dependencies yourself before you run it.";

export const HOSTED_SETUP_RECOVERY =
  "The clone is in place. Read the setup output, fix reintersect.toml or the failing command in the clone, run that command again yourself, then push the fix with PushHostedRepository.";
