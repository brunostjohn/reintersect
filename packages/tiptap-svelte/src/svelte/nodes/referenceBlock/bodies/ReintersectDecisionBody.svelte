<script lang="ts">
  import type { ReintersectDecisionData } from "#svelte/nodes/externalReference/types.ts";
  import { m } from "@reintersect/copy/messages";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { Array, Option, pipe } from "effect";
  import {
    REFERENCE_BODY_META_CLASS,
    REFERENCE_PILL_CLASS,
  } from "#svelte/nodes/externalReference/visual.ts";

  interface Props {
    decision: ReintersectDecisionData;
  }

  const { decision }: Props = $props();

  const OWNER_LIMIT = 3;

  const decisionCurrent = $derived(decision.post?.currentDecisionId === decision.id);
  const owners = $derived(
    pipe(
      decision.participants,
      Array.filter(({ role }) => role === "action_owner"),
      Array.filterMap(({ member }) =>
        Option.map(Option.fromNullable(member), (known) => ({
          id: known.id,
          name: known.name || m.circles_reference_unknown_participant(),
          imageUrl: known.imageUrl,
        })),
      ),
    ),
  );
  const shownOwners = $derived(owners.slice(0, OWNER_LIMIT));
</script>

<div class="flex min-w-0 flex-col gap-2">
  {#if decision.titleText.trim()}
    <p class="truncate text-[13px] leading-[1.4] text-foreground/85">{decision.titleText}</p>
  {/if}
  <p class={REFERENCE_BODY_META_CLASS}>
    <span class={REFERENCE_PILL_CLASS}
      >{decisionCurrent ? m.editor_references_decision_current() : m.common_labels_superseded()}</span
    >
    {#if shownOwners.length > 0}
      <span class="inline-flex min-w-0 items-center gap-1.5">
        <span class="flex shrink-0 items-center -space-x-1.5">
          {#each shownOwners as owner (owner.id)}
            <FacehashAvatar
              id={owner.id}
              name={owner.name}
              imageUrl={owner.imageUrl}
              class="size-5 shrink-0 rounded-full text-[9px] ring-2 ring-background"
            />
          {/each}
        </span>
        <span class="min-w-0 truncate">{owners.map(({ name }) => name).join(", ")}</span>
      </span>
    {/if}
  </p>
</div>
