<script module lang="ts">
  import type { ToolApprovalRequestedOutput } from "@reintersect/background-jobs/ai/approvals";
  import type { ToolApprovalStatus, ToolApprovalViewer } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    STORY_APP_ID,
    STORY_DEPLOY_TREE,
    STORY_MANY_ARGUMENTS,
    STORY_MEMBER_PREVIEW_TREE,
    STORY_PLACED_BLOCK_ID,
    storyApprovalRequest,
  } from "$lib/components/agents/integrations/storyFixtures";
  import ToolApprovalCard from "./ToolApprovalCard.svelte";
  import ToolApprovalCardStoryHost from "./ToolApprovalCardStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Tool approval card",
    component: ToolApprovalCard,
  });

  const APP = { appId: STORY_APP_ID, iconAssetId: null };

  const ATTRIBUTION = { name: "Acme Deploys" };

  const DEPLOY = storyApprovalRequest({ preview: STORY_DEPLOY_TREE });

  const DESTRUCTIVE = storyApprovalRequest({
    toolTitle: "Delete environment",
    summary: "Deletes the preview environment and every deploy in it. This can't be undone.",
    arguments: [{ label: "environment", value: "preview-checkout-safari" }],
    destructive: true,
  });

  const LINEAR = storyApprovalRequest({
    appName: "Linear",
    appId: undefined,
    connectorId: "connector-story",
    toolTitle: "create_issue",
    summary: "Create a new issue in a Linear team.",
    arguments: STORY_MANY_ARGUMENTS,
  });

  const LAST_SECONDS = storyApprovalRequest({ expiresAt: Date.now() + 38_000 });

  const MEMBER_PREVIEW = storyApprovalRequest({ preview: STORY_MEMBER_PREVIEW_TREE });

  const PLACED_BLOCK = storyApprovalRequest({
    toolTitle: "Promote",
    summary: "Runs Promote on the deploy block already in Releases.",
    arguments: [],
    previewBlock: {
      blockId: STORY_PLACED_BLOCK_ID,
      appId: STORY_APP_ID,
      blockType: "go-no-go",
      title: "Go or no go",
      summary: STORY_DEPLOY_TREE.attrs.summary,
    },
  });
</script>

{#snippet card(
  request: ToolApprovalRequestedOutput,
  status: ToolApprovalStatus,
  viewer: ToolApprovalViewer,
  withApp: boolean,
)}
  <div class="bg-background mx-auto max-w-xl p-4">
    <ToolApprovalCard
      {request}
      {status}
      nowMs={Date.now()}
      {viewer}
      app={withApp ? APP : undefined}
      attribution={ATTRIBUTION}
      onApprove={() => undefined}
      onDeny={() => undefined}
    />
  </div>
{/snippet}

<Story name="Waiting for you" asChild>{@render card(DEPLOY, "pending", "approver", true)}</Story>

<Story name="Waiting for someone else" asChild>
  {@render card(DEPLOY, "pending", "observer", true)}
</Story>

<Story name="Approver loading" asChild>{@render card(DEPLOY, "pending", "unknown", true)}</Story>

<Story name="Destructive" asChild>{@render card(DESTRUCTIVE, "pending", "approver", true)}</Story>

<Story name="Long and many arguments" asChild>
  {@render card(LINEAR, "pending", "approver", false)}
</Story>

<Story name="Last seconds" asChild>
  {@render card(LAST_SECONDS, "pending", "approver", true)}
</Story>

<Story name="Approved" asChild>{@render card(DEPLOY, "approved", "approver", true)}</Story>

<Story name="Denied" asChild>{@render card(DEPLOY, "denied", "observer", true)}</Story>

<Story name="Expired" asChild>{@render card(DEPLOY, "expired", "approver", true)}</Story>

<Story name="Block with a part only you can see" asChild>
  {@render card(MEMBER_PREVIEW, "pending", "approver", true)}
</Story>

<Story name="Live placed block" asChild>
  <ToolApprovalCardStoryHost placedBlock="live">
    {@render card(PLACED_BLOCK, "pending", "approver", true)}
  </ToolApprovalCardStoryHost>
</Story>

<Story name="Live placed block loading" asChild>
  <ToolApprovalCardStoryHost placedBlock="loading">
    {@render card(PLACED_BLOCK, "pending", "approver", true)}
  </ToolApprovalCardStoryHost>
</Story>

<Story name="Live placed block removed" asChild>
  <ToolApprovalCardStoryHost placedBlock="removed">
    {@render card(PLACED_BLOCK, "pending", "approver", true)}
  </ToolApprovalCardStoryHost>
</Story>
