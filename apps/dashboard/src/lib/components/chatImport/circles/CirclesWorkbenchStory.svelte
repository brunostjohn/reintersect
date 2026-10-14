<script lang="ts">
  import type { ChatImportMethod, ChatImportProvider } from "$lib/components/chatImport/types";
  import type { CirclesDraftSource, ExistingCircle } from "./types";
  import type { WorkbenchStateOptions } from "./workbenchState.svelte";
  import { m } from "@reintersect/copy/messages";
  import { Toaster, Tooltip } from "@reintersect/ui";
  import { Option } from "effect";
  import { untrack } from "svelte";
  import CirclesWorkbench from "./CirclesWorkbench.svelte";
  import { circleDisplayName } from "./circleDraftGroup";
  import { createCirclesLabel } from "./circlesCopy";
  import { CirclesDraft } from "./circlesDraft.svelte";
  import { provideCirclesStoryContext } from "./circlesStoryContext";
  import { STORY_CHANNELS, STORY_GROUPS, STORY_WINDOW_DAYS } from "./circlesStoryFixtures";
  import { createBlockers } from "./createBlockers";
  import { sourceCopyFor } from "./sourceCopy";
  import WidenDialog from "./WidenDialog.svelte";
  import WorkbenchFooter from "./WorkbenchFooter.svelte";

  interface Props {
    source?: CirclesDraftSource;
    provider?: ChatImportProvider;
    method?: ChatImportMethod;
    initial?: WorkbenchStateOptions;
    editable?: boolean;
    connectNotes?: boolean;
    existingCircles?: readonly ExistingCircle[];
    prepare?: (draft: CirclesDraft) => void;
  }

  const NO_EXISTING_CIRCLES: readonly ExistingCircle[] = [];

  const {
    source = { groups: STORY_GROUPS, channels: STORY_CHANNELS, windowDays: STORY_WINDOW_DAYS },
    provider = "slack",
    method = "oauth",
    initial,
    editable = true,
    connectNotes = true,
    existingCircles = NO_EXISTING_CIRCLES,
    prepare,
  }: Props = $props();

  provideCirclesStoryContext(null);

  const draft = new CirclesDraft(() => source);

  const copy = $derived(sourceCopyFor(provider, method));
  const blockers = $derived(createBlockers(draft.overview, copy));
  const general = $derived(Option.getOrUndefined(draft.overview.general));

  let wideningGeneral = $state(false);

  const create = () => {
    if (Option.isSome(draft.overview.generalToWiden)) wideningGeneral = true;
  };

  const widenGeneral = () => {
    if (general) draft.widen(general.key);
  };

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
        {method}
        {editable}
        windowDays={source.windowDays}
        {connectNotes}
        chat={source.chat ?? false}
        {existingCircles}
        {initial}
      />

      {#if editable}
        <WorkbenchFooter
          primaryLabel={createCirclesLabel(draft.overview.createCount)}
          onPrimary={create}
          primaryDisabled={!(draft.overview.valid && draft.overview.withinLimits)}
          onBack={() => undefined}
          notes={blockers}
          bulkBarOpen={draft.selection.size > 0}
        />

        <WidenDialog
          bind:open={wideningGeneral}
          circle={general ? circleDisplayName(general) : ""}
          channels={general?.privateSources ?? []}
          general
          note={copy.widenNote}
          onConfirm={widenGeneral}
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
