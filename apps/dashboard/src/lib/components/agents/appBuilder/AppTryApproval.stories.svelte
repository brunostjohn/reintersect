<script module lang="ts">
  import type { ToolApprovalRow, ToolApprovalStatus } from "$lib/components/agents/approvals";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppBuilderStoryHost from "./AppBuilderStoryHost.svelte";
  import AppTryApproval from "./AppTryApproval.svelte";
  import { STORY_TRY_APPROVAL } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/App try approval",
    component: AppTryApproval,
  });

  const rowFor = (memberId: string): ToolApprovalRow => ({
    id: "approval-try-standup",
    toolCallId: "call-app-builder",
    itemIndex: 0,
    memberId,
    status: "Pending",
    expiresAt: STORY_TRY_APPROVAL.expiresAt,
  });
</script>

{#snippet approval(status: ToolApprovalStatus, row: ToolApprovalRow | undefined)}
  <AppBuilderStoryHost>
    <AppTryApproval pending={{ request: STORY_TRY_APPROVAL, status }} {row} nowMs={Date.now()} />
  </AppBuilderStoryHost>
{/snippet}

<Story name="Waiting for you" asChild>{@render approval("pending", rowFor("member-story"))}</Story>

<Story name="Waiting for a teammate" asChild>
  {@render approval("pending", rowFor("member-teammate"))}
</Story>

<Story name="Approver loading" asChild>{@render approval("pending", undefined)}</Story>

<Story name="Approved" asChild>{@render approval("approved", rowFor("member-story"))}</Story>

<Story name="Denied" asChild>{@render approval("denied", rowFor("member-story"))}</Story>

<Story name="Expired" asChild>{@render approval("expired", rowFor("member-story"))}</Story>
