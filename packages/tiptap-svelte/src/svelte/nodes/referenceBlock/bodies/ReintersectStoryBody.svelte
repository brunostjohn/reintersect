<script lang="ts">
  import type {
    ReintersectStoryData,
    ReintersectStoryOutsidePerson,
  } from "#svelte/nodes/externalReference/types.ts";
  import { m } from "@reintersect/copy/messages";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import { Option } from "effect";
  import ReintersectStoryPhase from "#svelte/nodes/externalReference/ReintersectStoryPhase.svelte";
  import { storyLifecycleOf } from "#svelte/nodes/externalReference/storyReference.ts";
  import {
    REFERENCE_BODY_LINE_CLASS,
    REFERENCE_BODY_META_CLASS,
    REFERENCE_PILL_CLASS,
  } from "#svelte/nodes/externalReference/visual.ts";

  interface Props {
    story: ReintersectStoryData;
    phaseLabel: string;
    phaseLead?: ReintersectStoryOutsidePerson;
    emphasized: boolean;
  }

  const { story, phaseLabel, phaseLead, emphasized }: Props = $props();

  const whereStands = $derived(story.whereStands?.trim() ?? "");
  const lifecycle = $derived(Option.getOrUndefined(storyLifecycleOf(story)));
  const lastActivity = useTimestamp(() => ({ time: new Date(story.lastActivityAt), live: false }));
</script>

<div class="flex min-w-0 flex-col gap-2" data-reintersect-story={story.id}>
  <p class={REFERENCE_BODY_META_CLASS}>
    {#if lifecycle}
      <span class={REFERENCE_PILL_CLASS} data-story-lifecycle={lifecycle}
        >{m.editor_references_story_lifecycle({ state: lifecycle })}</span
      >
    {:else}
      <ReintersectStoryPhase phase={story.phase} label={phaseLabel} lead={phaseLead} {emphasized} />
    {/if}
    <span class="shrink-0 tabular-nums"
      >{m.editor_references_last_activity({ time: lastActivity.time })}</span
    >
  </p>
  {#if whereStands}
    <p class="line-clamp-2 break-words {REFERENCE_BODY_LINE_CLASS}">{whereStands}</p>
  {/if}
</div>
