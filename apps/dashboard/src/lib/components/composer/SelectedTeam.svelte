<script lang="ts">
  import { eden, queries } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { Skeleton } from "@reintersect/ui";
  import { X } from "@reintersect/ui/icons";
  import { onMount } from "svelte";
  import { slide } from "svelte/transition";
  import { createQuery } from "@tanstack/svelte-query";

  interface Props {
    slug: string;
    onRemove?: () => void;
    onSelectedTeamIsLegit?: () => void;
  }

  const { slug, onRemove, onSelectedTeamIsLegit }: Props = $props();

  const teamOptions = $derived(queries.team({ slug }).get.queryOptions({ params: { slug } }));
  const teamQuery = createQuery(reactiveQueryArgs(() => teamOptions));

  onMount(() => {
    const unlisten = teamQuery.subscribe(({ data, isLoading }) => {
      if (!isLoading && !data) {
        onRemove?.();
      }

      if (!isLoading && data) {
        onSelectedTeamIsLegit?.();
      }
    });

    return () => {
      unlisten();
    };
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
  };
</script>

<div class="mx-4 mt-2">
  {#if $teamQuery.data}
    <button
      class="flex items-center rounded-full border px-4 py-2 outline-muted-foreground"
      onmouseenter={() => (hover = true)}
      onmouseleave={() => (hover = false)}
      onclick={() => onRemove?.()}
      onkeydown={handleKeyDown}
      bind:this={buttonRef}
    >
      <span class="pointer-events-none mr-2">{$teamQuery.data.emoji}</span>
      <p class="pointer-events-none">{$teamQuery.data.name}</p>

      {#if hover}
        <div class="ml-2 size-4" transition:slide={{ axis: "x" }}>
          <X class="size-4" />
        </div>
      {/if}
    </button>
  {:else}
    <div class="pointer-events-none flex w-fit items-center gap-2 rounded-full border px-4 py-2">
      <Skeleton class="size-6 rounded-full" />
      <Skeleton class="h-4 w-32" />
    </div>
  {/if}
</div>
