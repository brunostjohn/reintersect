<script module lang="ts">
  import type { HostedRepositoryToolPart } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HostedRepositoryToolStep from "./HostedRepositoryToolStep.svelte";
  import {
    STORY_CREATED_ON_GITHUB,
    STORY_CREATED_STORED,
    STORY_CREATED_STORED_NEEDS_CONNECTION,
    STORY_CREATED_STORED_NEEDS_INSTALL,
    STORY_CREATED_STORED_PERSONAL_ACCOUNT,
    STORY_CREATED_UNPUSHED,
    STORY_GITHUB_REPOSITORY,
    STORY_PUSH_REFUSAL,
    STORY_STORED_REPOSITORY,
    storyHostedPart,
  } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Hosted repository tool step",
    component: HostedRepositoryToolStep,
  });

  const CLONE = "tool-CloneHostedRepository";
  const PULL = "tool-PullHostedRepository";
  const PUSH = "tool-PushHostedRepository";
  const LIST = "tool-ListHostedRepositories";
  const CLONE_PATH = "/reintersect/sandbox/reintersect-apps/oncall-handover";

  const CREATING = storyHostedPart();
  const CREATED_ON_GITHUB = storyHostedPart({
    state: "output-available",
    output: STORY_CREATED_ON_GITHUB,
  });
  const CREATED_STORED = storyHostedPart({
    state: "output-available",
    output: STORY_CREATED_STORED,
  });
  const CREATED_STORED_NEEDS_INSTALL = storyHostedPart({
    state: "output-available",
    output: STORY_CREATED_STORED_NEEDS_INSTALL,
  });
  const CREATED_STORED_NEEDS_CONNECTION = storyHostedPart({
    state: "output-available",
    output: STORY_CREATED_STORED_NEEDS_CONNECTION,
  });
  const CREATED_STORED_PERSONAL_ACCOUNT = storyHostedPart({
    state: "output-available",
    output: STORY_CREATED_STORED_PERSONAL_ACCOUNT,
  });
  const CREATED_UNPUSHED = storyHostedPart({
    state: "output-available",
    output: STORY_CREATED_UNPUSHED,
  });
  const CREATE_REFUSED = storyHostedPart({
    state: "output-available",
    output: {
      status: "refused",
      reason: "app-already-linked",
      message: "This app already keeps its source in a repository",
      recovery:
        "The app already has a repository, the repositoryId in this answer. Clone it with CloneHostedRepository and push there instead of creating another one.",
      repositoryId: STORY_GITHUB_REPOSITORY.repositoryId,
    },
  });
  const CREATE_FAILED = storyHostedPart({ state: "output-error", errorText: "Worker crashed" });

  const LISTING = storyHostedPart({ type: LIST, input: {} });
  const LISTED = storyHostedPart({
    type: LIST,
    state: "output-available",
    output: { repositories: [STORY_GITHUB_REPOSITORY, STORY_STORED_REPOSITORY], truncated: false },
  });
  const LISTED_NONE = storyHostedPart({
    type: LIST,
    state: "output-available",
    output: { repositories: [], truncated: false },
  });

  const CLONING = storyHostedPart({ type: CLONE });
  const CLONED = storyHostedPart({
    type: CLONE,
    state: "output-available",
    output: {
      status: "cloned",
      repository: STORY_STORED_REPOSITORY,
      path: CLONE_PATH,
      branch: "main",
      headSha: STORY_STORED_REPOSITORY.headSha,
    },
  });
  const CLONED_EMPTY = storyHostedPart({
    type: CLONE,
    state: "output-available",
    output: {
      status: "initialized-empty",
      repository: { ...STORY_STORED_REPOSITORY, headSha: null },
      path: CLONE_PATH,
      branch: "main",
      headSha: null,
    },
  });

  const PULLED = storyHostedPart({
    type: PULL,
    state: "output-available",
    output: {
      status: "fast-forwarded",
      repository: STORY_GITHUB_REPOSITORY,
      path: CLONE_PATH,
      headSha: STORY_GITHUB_REPOSITORY.headSha,
      remoteSha: STORY_GITHUB_REPOSITORY.headSha,
    },
  });
  const PULL_DIVERGED = storyHostedPart({
    type: PULL,
    state: "output-available",
    output: {
      status: "diverged",
      repository: STORY_GITHUB_REPOSITORY,
      path: CLONE_PATH,
      headSha: "9a8b7c6d5e4f",
      remoteSha: STORY_GITHUB_REPOSITORY.headSha,
      recovery: "Rebase onto origin/main, then push again.",
    },
  });

  const PUSHED_OUTPUT = {
    status: "pushed",
    repository: STORY_GITHUB_REPOSITORY,
    path: CLONE_PATH,
    branch: "main",
    headSha: STORY_GITHUB_REPOSITORY.headSha,
    committed: true,
    firstPush: false,
  };

  const PUSHING = storyHostedPart({ type: PUSH });
  const PUSHED = storyHostedPart({ type: PUSH, state: "output-available", output: PUSHED_OUTPUT });
  const PUSH_UP_TO_DATE = storyHostedPart({
    type: PUSH,
    state: "output-available",
    output: { ...PUSHED_OUTPUT, status: "up-to-date", committed: false },
  });
  const PUSH_REFUSED = storyHostedPart({
    type: PUSH,
    state: "output-available",
    output: STORY_PUSH_REFUSAL,
  });
  const PUSH_FAILED = storyHostedPart({
    type: PUSH,
    state: "output-error",
    errorText: "Timed out",
  });
  const PUSH_STOPPED = storyHostedPart({ type: PUSH, stopped: true });
</script>

{#snippet step(part: HostedRepositoryToolPart, shimmer = false)}
  <div class="max-w-xl p-4">
    <HostedRepositoryToolStep {part} isLast {shimmer} />
  </div>
{/snippet}

<Story name="Creating a repository" asChild>{@render step(CREATING, true)}</Story>

<Story name="Created on GitHub" asChild>{@render step(CREATED_ON_GITHUB)}</Story>

<Story name="Created on code.storage" asChild>{@render step(CREATED_STORED)}</Story>

<Story name="Created on code.storage, GitHub app not installed" asChild>
  {@render step(CREATED_STORED_NEEDS_INSTALL)}
</Story>

<Story name="Created on code.storage, GitHub not connected" asChild>
  {@render step(CREATED_STORED_NEEDS_CONNECTION)}
</Story>

<Story name="Created on code.storage, personal GitHub account" asChild>
  {@render step(CREATED_STORED_PERSONAL_ACCOUNT)}
</Story>

<Story name="Created but the first push was refused" asChild>
  {@render step(CREATED_UNPUSHED)}
</Story>

<Story name="Create refused" asChild>{@render step(CREATE_REFUSED)}</Story>

<Story name="Create failed" asChild>{@render step(CREATE_FAILED)}</Story>

<Story name="Looking up repositories" asChild>{@render step(LISTING, true)}</Story>

<Story name="Found repositories" asChild>{@render step(LISTED)}</Story>

<Story name="Found no repositories" asChild>{@render step(LISTED_NONE)}</Story>

<Story name="Cloning" asChild>{@render step(CLONING, true)}</Story>

<Story name="Cloned" asChild>{@render step(CLONED)}</Story>

<Story name="Cloned an empty repository" asChild>{@render step(CLONED_EMPTY)}</Story>

<Story name="Pulled" asChild>{@render step(PULLED)}</Story>

<Story name="Pull diverged" asChild>{@render step(PULL_DIVERGED)}</Story>

<Story name="Pushing" asChild>{@render step(PUSHING, true)}</Story>

<Story name="Pushed" asChild>{@render step(PUSHED)}</Story>

<Story name="Push already up to date" asChild>{@render step(PUSH_UP_TO_DATE)}</Story>

<Story name="Push refused" asChild>{@render step(PUSH_REFUSED)}</Story>

<Story name="Push failed" asChild>{@render step(PUSH_FAILED)}</Story>

<Story name="Push stopped" asChild>{@render step(PUSH_STOPPED)}</Story>
