<script lang="ts">
  import type { ReferenceBlockBodyProps } from "#svelte/nodes/externalReference/providers/types.ts";
  import { m } from "@reintersect/copy/messages";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import ReintersectMessageMeta from "#svelte/nodes/externalReference/ReintersectMessageMeta.svelte";
  import { useReintersectReference } from "#svelte/nodes/externalReference/useReintersectReference.svelte.ts";
  import { useStoryPhase } from "#svelte/nodes/externalReference/useStoryPhase.svelte.ts";
  import { REFERENCE_BODY_LINE_CLASS } from "#svelte/nodes/externalReference/visual.ts";
  import ReintersectAgentBody from "./ReintersectAgentBody.svelte";
  import ReintersectCallBody from "./ReintersectCallBody.svelte";
  import ReintersectCircleBody from "./ReintersectCircleBody.svelte";
  import ReintersectDecisionBody from "./ReintersectDecisionBody.svelte";
  import ReintersectPersonBody from "./ReintersectPersonBody.svelte";
  import ReintersectPostBody from "./ReintersectPostBody.svelte";
  import ReintersectStoryBody from "./ReintersectStoryBody.svelte";

  const { details }: ReferenceBlockBodyProps = $props();

  const reintersect = $derived(details.provider === "reintersect" ? details : undefined);
  const reference = useReintersectReference(() => reintersect);
  const post = $derived(reference.post);
  const decision = $derived(reference.decision);
  const conversation = $derived(reference.conversation);
  const message = $derived(reference.message);
  const call = $derived(reference.call);
  const story = $derived(reference.story);
  const person = $derived(reference.person);
  const circle = $derived(reference.circle);
  const storyPhase = useStoryPhase(() => story);

  const summary = $derived(
    reintersect?.kind === "agent" && reintersect.access === "full"
      ? reintersect.summary?.trim() || undefined
      : undefined,
  );
</script>

<div class="min-w-0" data-reintersect-body={reference.status}>
  {#if reference.status === "private"}
    <p class={REFERENCE_BODY_LINE_CLASS}>{reference.privateLabel}</p>
  {:else if reference.status === "error"}
    <p class={REFERENCE_BODY_LINE_CLASS}>
      {m.editor_references_reintersect_load_failed({ noun: reference.noun })}
    </p>
  {:else if post}
    <ReintersectPostBody {post} />
  {:else if message}
    <ReintersectMessageMeta {message} />
  {:else if decision}
    <ReintersectDecisionBody {decision} />
  {:else if conversation}
    <ReintersectAgentBody id={reference.id} {conversation} {summary} />
  {:else if call}
    <ReintersectCallBody {call} url={reintersect?.url} />
  {:else if story && storyPhase.settled && storyPhase.label}
    <ReintersectStoryBody
      {story}
      phaseLabel={storyPhase.label}
      phaseLead={storyPhase.lead}
      emphasized={storyPhase.emphasized}
    />
  {:else if person}
    <ReintersectPersonBody {person} />
  {:else if circle}
    <ReintersectCircleBody {circle} />
  {:else}
    <div class="flex flex-col gap-2" data-reintersect-loading>
      <Skeleton class="h-3.5 w-3/5 rounded" />
      <Skeleton class="h-3.5 w-2/5 rounded" />
    </div>
  {/if}
</div>
