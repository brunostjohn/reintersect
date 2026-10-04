<script lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import type { CirclesDraftSource } from "./types";
  import type { WorkbenchStateOptions } from "./workbenchState.svelte";
  import { m } from "@reintersect/copy/messages";
  import { Toaster, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import CirclesWorkbench from "./CirclesWorkbench.svelte";
  import { createCirclesLabel } from "./circlesCopy";
  import { CirclesDraft } from "./circlesDraft.svelte";
  import { provideCirclesStoryContext } from "./circlesStoryContext";
  import { STORY_CHANNELS, STORY_GROUPS, STORY_WINDOW_DAYS } from "./circlesStoryFixtures";
  import { createBlockers } from "./createBlockers";
  import { SOURCE_COPY } from "./sourceCopy";
  import WorkbenchFooter from "./WorkbenchFooter.svelte";

  interface Props {
    source?: CirclesDraftSource;
    provider?: ChatImportProvider;
    initial?: WorkbenchStateOptions;
    editable?: boolean;
    connectNotes?: boolean;
    prepare?: (draft: CirclesDraft) => void;
  }

  const {
    source = { groups: STORY_GROUPS, channels: STORY_CHANNELS, windowDays: STORY_WINDOW_DAYS },
    provider = "slack",
    initial,
    editable = true,
    connectNotes = true,
    prepare,
  }: Props = $props();

  provideCirclesStoryContext(null);

  const draft = new CirclesDraft(() => source);

  const blockers = $derived(createBlockers(draft.overview, SOURCE_COPY[provider]));

  $effect.pre(() => {
    untrack(() => prepare?.(draft));
  });
</script>

<Tooltip.Provider>
  <div class="h-dvh overflow-y-auto overscroll-contain bg-background text-foreground">
    <div class="w-full max-w-screen-xl p-4">
      <CirclesWorkbench
        {draft}
        {provider}
        {editable}
        windowDays={source.windowDays}
        {connectNotes}
        {initial}
      />

      {#if editable}
        <WorkbenchFooter
          primaryLabel={createCirclesLabel(draft.overview.createCount)}
          onPrimary={() => undefined}
          primaryDisabled={!(draft.overview.valid && draft.overview.withinLimits)}
          onBack={() => undefined}
          notes={blockers}
          bulkBarOpen={draft.selection.size > 0}
        />
      {:else}
        <WorkbenchFooter
          primaryLabel={m.common_actions_continue()}
          onPrimary={() => undefined}
          onBack={() => undefined}
        />
      {/if}
    </div>
  </div>
</Tooltip.Provider>

<Toaster />
