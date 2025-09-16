<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import { X } from "@reintersect/ui/icons";
  // eslint-disable-next-line import-x/no-duplicates
  import { slide } from "svelte/transition";
  import { useZeroQuery } from "$lib/components/zero";
  import { thisCircle } from "@reintersect/backend/zeroSchema";
  import { useSession } from "$lib/hooks";
  // eslint-disable-next-line import-x/no-duplicates
  import { untrack } from "svelte";

  interface Props {
    slug: string;
    onRemove?: () => void;
    onSelectedTeamIsLegit?: () => void;
  }

  const { slug, onRemove, onSelectedTeamIsLegit }: Props = $props();

  const session = useSession();
  const teamQuery = useZeroQuery(() =>
    thisCircle(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.session?.activeOrganizationId,
        userId: $session.data?.member?.userId,
      },
      slug
    )
  );

  $effect(() => {
    if (!teamQuery.isFetching && !teamQuery.current) {
      console.log("onRemove");
      untrack(() => onRemove?.());
    }

    if (!teamQuery.isFetching && teamQuery.current) {
      console.log("onSelectedTeamIsLegit");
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
  };
</script>

<div class="mx-4 mt-2">
  {#if !teamQuery.isFetching && teamQuery.current}
    <button
      class="outline-muted-foreground flex items-center rounded-full border px-4 py-2"
      onmouseenter={() => (hover = true)}
      onmouseleave={() => (hover = false)}
      onclick={() => onRemove?.()}
      onkeydown={handleKeyDown}
      bind:this={buttonRef}
    >
      <span class="pointer-events-none mr-2">{teamQuery.current.emoji}</span>
      <p class="pointer-events-none">{teamQuery.current.name}</p>

      {#if hover}
        <div class="ml-2 size-4" transition:slide={{ axis: "x" }}>
          <X class="size-4" />
        </div>
      {/if}
    </button>
  {:else if teamQuery.isFetching}
    <div class="pointer-events-none flex w-fit items-center gap-2 rounded-full border px-4 py-2">
      <Skeleton class="size-6 rounded-full" />
      <Skeleton class="h-4 w-32" />
    </div>
  {/if}
</div>
