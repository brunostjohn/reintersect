import type {
  GithubFallbackReason,
  HostedRepositoryRefusal,
  HostedRepositorySummary,
} from "@reintersect/database/agentTranscript";
import type { HostedRepositoryToolPart } from "./types";

const PROJECT = "/reintersect/sandbox/reintersect-apps/oncall-handover";

const NEXT =
  "Push later changes with PushHostedRepository: each push commits what changed and fast-forwards the default branch. It never forces.";

const INSTALL_URL = "https://github.com/apps/reintersect-repositories/installations/new";

export const STORY_GITHUB_REPOSITORY: HostedRepositorySummary = {
  repositoryId: "repository-oncall-github",
  kind: "AppSource",
  name: "oncall-handover",
  provider: "github",
  url: "https://github.com/acme/oncall-handover",
  defaultBranch: "main",
  headSha: "4f2c9a1e7b3d5f60a8c1e2d3b4a5f6e7d8c9b0a1",
  lastPushedAt: "2026-10-17T09:12:00.000Z",
  moving: false,
  appId: "app-oncall-handover",
};

export const STORY_STORED_REPOSITORY: HostedRepositorySummary = {
  ...STORY_GITHUB_REPOSITORY,
  repositoryId: "repository-oncall-stored",
  provider: "code_storage",
  url: null,
};

export const STORY_PUSH_REFUSAL: HostedRepositoryRefusal = {
  status: "refused",
  reason: "branch-moved",
  message: "main changed on the remote; pull, then push again",
  recovery:
    "Someone pushed first. Call PullHostedRepository; if it answers diverged, rebase your commits onto origin/<branch> in the clone, then push again.",
  detail: "To https://github.com/acme/oncall-handover.git\n! [rejected] HEAD -> main (fetch first)",
};

export const storyHostedPart = (
  fields: Partial<HostedRepositoryToolPart> = {},
): HostedRepositoryToolPart => ({
  type: "tool-CreateHostedRepository",
  toolCallId: "call-hosted-repository",
  state: "input-available",
  input: { kind: "AppSource", appId: "app-oncall-handover", path: PROJECT },
  ...fields,
});

export const STORY_CREATED_ON_GITHUB = {
  status: "created",
  repository: STORY_GITHUB_REPOSITORY,
  path: PROJECT,
  branch: "main",
  headSha: STORY_GITHUB_REPOSITORY.headSha,
  pushed: true,
  linkedAppId: "app-oncall-handover",
  githubUnavailableReason: null,
  workspaceConfiguration: "added",
  next: NEXT,
};

const storedBecause = (reason: GithubFallbackReason, url: string | null) => ({
  ...STORY_CREATED_ON_GITHUB,
  repository: STORY_STORED_REPOSITORY,
  githubUnavailableReason: reason,
  githubFix: { reason, url },
});

export const STORY_CREATED_STORED = storedBecause("unavailable", null);

export const STORY_CREATED_STORED_NEEDS_INSTALL = storedBecause("app-not-installed", INSTALL_URL);

export const STORY_CREATED_STORED_NEEDS_CONNECTION = storedBecause("not-connected", null);

export const STORY_CREATED_STORED_PERSONAL_ACCOUNT = storedBecause("not-organization", null);

export const STORY_CREATED_UNPUSHED = {
  ...STORY_CREATED_ON_GITHUB,
  headSha: null,
  pushed: false,
  pushRefusal: STORY_PUSH_REFUSAL,
};
