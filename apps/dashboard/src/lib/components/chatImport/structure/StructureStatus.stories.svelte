<script module lang="ts">
  import type { StructureRow } from "./structureView";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StructureStatus from "./StructureStatus.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Structure status",
    component: StructureStatus,
  });

  const row = (overrides: Partial<StructureRow> = {}): StructureRow => ({
    historyMode: "chat",
    structureStatus: "running",
    structureMessagesTotal: 3820,
    structureMessagesDone: 1240,
    structureConversations: 96,
    ...overrides,
  });

  const DONE = row({
    structureStatus: "completed",
    structureMessagesDone: 3820,
    structureConversations: 212,
  });

  const ONE_CONVERSATION = row({
    structureStatus: "completed",
    structureMessagesTotal: 12,
    structureMessagesDone: 12,
    structureConversations: 1,
  });
</script>

<Story asChild name="Sorting">
  <div class="w-[560px]"><StructureStatus row={row()} /></div>
</Story>

<Story asChild name="Sorting at phone width">
  <div class="w-[343px]"><StructureStatus row={row()} /></div>
</Story>

<Story asChild name="Just started">
  <div class="w-[560px]">
    <StructureStatus row={row({ structureStatus: "queued", structureMessagesDone: 0 })} />
  </div>
</Story>

<Story asChild name="Done">
  <div class="w-[560px]"><StructureStatus row={DONE} /></div>
</Story>

<Story asChild name="One conversation">
  <div class="w-[560px]"><StructureStatus row={ONE_CONVERSATION} /></div>
</Story>

<Story asChild name="Nothing to sort">
  <div class="w-[560px]"><StructureStatus row={row({ structureMessagesTotal: 0 })} /></div>
</Story>

<Story asChild name="Import without chat">
  <div class="w-[560px]"><StructureStatus row={row({ historyMode: "archive" })} /></div>
</Story>
