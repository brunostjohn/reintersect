<script module lang="ts">
  import type { IndexedChainPart } from "$lib/components/agents/parts/types";
  import type { AppBuilderToolPart } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppBuilderStoryHost from "./AppBuilderStoryHost.svelte";
  import PendingTryApprovals from "./PendingTryApprovals.svelte";
  import {
    STORY_CONVERSATION_ID,
    STORY_TRY_ANSWER,
    STORY_TRY_APPROVAL,
    storyTryPart,
  } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Pending try approvals",
    component: PendingTryApprovals,
  });

  const NO_FULL_PARTS = new Map();

  const itemsOf = (...parts: ReadonlyArray<AppBuilderToolPart>) =>
    parts.map((part, partIndex) => ({ part, partIndex })) as unknown as IndexedChainPart[];

  const TRIED = storyTryPart({ state: "output-available", output: STORY_TRY_ANSWER });
  const WAITING = storyTryPart({
    state: "output-available",
    preliminary: true,
    output: STORY_TRY_APPROVAL,
  });
</script>

{#snippet pending(
  items: IndexedChainPart[],
  approval?: "Pending" | "Approved" | "loading" | "error",
)}
  <AppBuilderStoryHost {approval}>
    <PendingTryApprovals {items} fullParts={NO_FULL_PARTS} conversationId={STORY_CONVERSATION_ID} />
  </AppBuilderStoryHost>
{/snippet}

<Story name="Approval waiting under a collapsed chain" asChild>
  {@render pending(itemsOf(TRIED, WAITING), "Pending")}
</Story>

<Story name="Approval status still loading" asChild>
  {@render pending(itemsOf(WAITING), "loading")}
</Story>

<Story name="Approval status failed to load" asChild>
  {@render pending(itemsOf(WAITING), "error")}
</Story>

<Story name="Approved already, nothing to show" asChild>
  {@render pending(itemsOf(WAITING), "Approved")}
</Story>

<Story name="No try waiting" asChild>{@render pending(itemsOf(TRIED))}</Story>
