<script lang="ts">
  import X from "@lucide/svelte/icons/x";
  import { queries } from "@reintersect/backend/zero";
  import { Skeleton } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { slide } from "svelte/transition";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    slug: string;
    onRemove?: () => void;
    onSelectedTeamIsLegit?: () => void;
    onArrowDownToNext?: () => void;
  }

  const { slug, onRemove, onSelectedTeamIsLegit, onArrowDownToNext }: Props = $props();

  const teamQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));

  $effect(() => {
    if (!teamQuery.current) {
      untrack(() => onRemove?.());
    }

    if (teamQuery.current) {
      untrack(() => onSelectedTeamIsLegit?.());
    }
  });

  let hover = $state(false);
  let buttonRef: HTMLButtonElement = $state(null)!;

  export const focus = () => {
    buttonRef.focus();
  };

  export const blur = () => {
    buttonRef.blur();
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      onRemove?.();
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      onArrowDownToNext?.();
    }
  };
</script>

<div class="mx-4 mt-2">
  {#if teamQuery.current}
    <button
      type="button"
      class="flex items-center rounded-full border px-4 py-2 outline-muted-foreground"
      onmouseenter={() => (hover = true)}
      onmouseleave={() => (hover = false)}
      onclick={() => onRemove?.()}
      onkeydown={handleKeyDown}
      bind:this={buttonRef}
    >
      <span class="pointer-events-none mr-2">{teamQuery.current.emoji}</span>
      <p class="pointer-events-none">{teamQuery.current.name}</p>

      {#if hover}
        <div class="ml-2 size-4" transition:slide={{ axis: "x" }}><X class="size-4" /></div>
      {/if}
    </button>
  {:else}
    <div class="pointer-events-none flex w-fit items-center gap-2 rounded-full border px-4 py-2">
      <Skeleton class="size-6 rounded-full" />
      <Skeleton class="h-4 w-32" />
    </div>
  {/if}
</div>
