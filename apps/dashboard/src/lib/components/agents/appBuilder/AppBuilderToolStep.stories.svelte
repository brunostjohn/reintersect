<script module lang="ts">
  import type { AppBuilderToolPart, PublishRequestView } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppBuilderStoryHost from "./AppBuilderStoryHost.svelte";
  import AppBuilderToolStep from "./AppBuilderToolStep.svelte";
  import {
    STORY_CONVERSATION_ID,
    STORY_PREVIEW,
    STORY_PROPOSAL,
    STORY_TRY_ANSWER,
    STORY_TRY_APPROVAL,
    storyPart,
    storyRequest,
    storyTryPart,
  } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/App builder tool step",
    component: AppBuilderToolStep,
  });

  const PUBLISH = "tool-ProposeAppPublish";

  const PREVIEWING = storyPart();
  const PREVIEW_READY = storyPart({ state: "output-available", output: STORY_PREVIEW });
  const PREVIEW_NOT_FOUND = storyPart({
    state: "output-available",
    output: { status: "failed", reason: "not-found" },
  });
  const PREVIEW_ERRORED = storyPart({ state: "output-error", errorText: "Timed out" });
  const PROPOSING = storyPart({ type: PUBLISH });
  const PROPOSED = storyPart({ type: PUBLISH, state: "output-available", output: STORY_PROPOSAL });
  const PROPOSE_REFUSED = storyPart({
    type: PUBLISH,
    state: "output-available",
    output: { status: "failed", reason: "no-bundle" },
  });

  const TRYING = storyTryPart();
  const TRYING_UNNAMED = storyTryPart({ state: "input-streaming", input: { appId: "app" } });
  const TRIED = storyTryPart({ state: "output-available", output: STORY_TRY_ANSWER });
  const TRIED_WITHOUT_BLOCK = storyTryPart({
    state: "output-available",
    output: { ...STORY_TRY_ANSWER, block: undefined },
  });
  const TRIED_ACTION = storyTryPart({
    state: "output-available",
    output: { ...STORY_TRY_ANSWER, run: { kind: "messageAction", name: "summarize-thread" } },
  });
  const TRY_STREAMING = storyTryPart({
    state: "output-available",
    output: { ...STORY_TRY_ANSWER, status: "streaming" },
  });
  const TRY_DEFERRED = storyTryPart({
    state: "output-available",
    output: { ...STORY_TRY_ANSWER, status: "deferred", block: undefined },
  });
  const TRY_TIMED_OUT = storyTryPart({
    state: "output-available",
    output: { status: "failed", reason: "timeout", run: STORY_TRY_ANSWER.run, findings: [] },
  });
  const TRY_NEEDS_APPROVAL = storyTryPart({
    state: "output-available",
    output: { status: "failed", reason: "needs-approval", findings: [] },
  });
  const TRY_ERRORED = storyTryPart({ state: "output-error", errorText: "Worker crashed" });
  const TRY_WAITING = storyTryPart({
    state: "output-available",
    preliminary: true,
    output: STORY_TRY_APPROVAL,
  });
  const TRY_DENIED = storyTryPart({
    state: "output-available",
    output: { status: "denied", approvalId: STORY_TRY_APPROVAL.approvalId, message: "Denied" },
  });
  const TRY_EXPIRED = storyTryPart({
    state: "output-available",
    output: { status: "expired", approvalId: STORY_TRY_APPROVAL.approvalId, message: "Expired" },
  });

  const LINK = "tool-LinkAppRepository";
  const LINKING = storyPart({ type: LINK });
  const LINKED = storyPart({
    type: LINK,
    state: "output-available",
    output: {
      status: "linked",
      appId: STORY_PREVIEW.appId,
      appName: STORY_PREVIEW.appName,
      repository: {
        repositoryId: "repository-standup-poll",
        kind: "AppSource",
        name: "standup-poll",
        provider: "github",
        url: "https://github.com/acme/standup-poll",
        defaultBranch: "main",
        headSha: "4f2c9a1e7b3d5f60a8c1e2d3b4a5f6e7d8c9b0a1",
        lastPushedAt: "2026-10-17T09:12:00.000Z",
        moving: false,
        appId: STORY_PREVIEW.appId,
      },
    },
  });
  const LINK_REFUSED = storyPart({
    type: LINK,
    state: "output-available",
    output: {
      status: "refused",
      reason: "app-forbidden",
      message: "Only the app's owner and workspace admins can keep its source",
      recovery: "Tell the member.",
    },
  });

  const ready = (fields: Parameters<typeof storyRequest>[0] = {}): PublishRequestView => ({
    _tag: "ready",
    request: storyRequest(fields),
  });
</script>

{#snippet step(part: AppBuilderToolPart, request?: PublishRequestView, shimmer = false)}
  <AppBuilderStoryHost {request}>
    <AppBuilderToolStep {part} isLast {shimmer} conversationId={STORY_CONVERSATION_ID} />
  </AppBuilderStoryHost>
{/snippet}

{#snippet tryStep(part: AppBuilderToolPart, approval?: "Pending", block?: "loading")}
  <AppBuilderStoryHost {approval} {block}>
    <AppBuilderToolStep {part} isLast shimmer={false} conversationId={STORY_CONVERSATION_ID} />
  </AppBuilderStoryHost>
{/snippet}

<Story name="Getting the playground link" asChild>
  {@render step(PREVIEWING, undefined, true)}
</Story>

<Story name="Preview ready" asChild>{@render step(PREVIEW_READY)}</Story>

<Story name="Preview not found" asChild>{@render step(PREVIEW_NOT_FOUND)}</Story>

<Story name="Preview errored" asChild>{@render step(PREVIEW_ERRORED)}</Story>

<Story name="Asking to publish" asChild>{@render step(PROPOSING, undefined, true)}</Story>

<Story name="Publish status loading" asChild>{@render step(PROPOSED, { _tag: "loading" })}</Story>

<Story name="Publish status failed" asChild>{@render step(PROPOSED, { _tag: "failed" })}</Story>

<Story name="Publish waiting for an admin" asChild>{@render step(PROPOSED, ready())}</Story>

<Story name="Publish for an admin to review" asChild>
  {@render step(PROPOSED, ready({ canDecide: true }))}
</Story>

<Story name="Publish approved" asChild>
  {@render step(PROPOSED, ready({ status: "approved", decidedBy: "Maya Chen" }))}
</Story>

<Story name="Publish refused" asChild>{@render step(PROPOSE_REFUSED)}</Story>

<Story name="Trying a command" asChild>{@render step(TRYING, undefined, true)}</Story>

<Story name="Trying before the command streams in" asChild>
  {@render step(TRYING_UNNAMED, undefined, true)}
</Story>

<Story name="Tried with a block" asChild>{@render step(TRIED)}</Story>

<Story name="Tried without a block" asChild>{@render step(TRIED_WITHOUT_BLOCK)}</Story>

<Story name="Tried a message action" asChild>{@render step(TRIED_ACTION)}</Story>

<Story name="Try still answering" asChild>{@render step(TRY_STREAMING)}</Story>

<Story name="Try answer deferred" asChild>{@render step(TRY_DEFERRED)}</Story>

<Story name="Try block loading" asChild>{@render tryStep(TRIED, undefined, "loading")}</Story>

<Story name="Try timed out" asChild>{@render step(TRY_TIMED_OUT)}</Story>

<Story name="Try needs approval in an unattended run" asChild>
  {@render step(TRY_NEEDS_APPROVAL)}
</Story>

<Story name="Try errored" asChild>{@render step(TRY_ERRORED)}</Story>

<Story name="Try waiting for your approval" asChild>
  {@render tryStep(TRY_WAITING, "Pending")}
</Story>

<Story name="Try approval denied" asChild>{@render step(TRY_DENIED)}</Story>

<Story name="Try approval expired" asChild>{@render step(TRY_EXPIRED)}</Story>

<Story name="Linking the app's repository" asChild>{@render step(LINKING, undefined, true)}</Story>

<Story name="Linked the app's repository" asChild>{@render step(LINKED)}</Story>

<Story name="Link refused" asChild>{@render step(LINK_REFUSED)}</Story>
