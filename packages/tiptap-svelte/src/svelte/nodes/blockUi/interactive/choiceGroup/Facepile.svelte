<script lang="ts">
  import type { IntegrationBlockVoter } from "#svelte/nodes/blockUi/context/index.ts";
  import { m } from "@reintersect/copy/messages";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";

  interface Props {
    voters: ReadonlyArray<IntegrationBlockVoter>;
  }

  const { voters }: Props = $props();

  const shown = $derived(voters.slice(0, 3));
  const overflow = $derived(voters.length - shown.length);
</script>

{#if voters.length > 0}
  <span class="mr-2 flex items-center -space-x-1.5" aria-hidden="true">
    {#each shown as voter (voter.memberId)}
      <FacehashAvatar
        id={voter.memberId}
        name={voter.name ?? ""}
        imageUrl={voter.imageUrl}
        class="size-5 shrink-0 rounded-full text-[9px] ring-[1.5px] ring-[var(--thread-surface,hsl(var(--background)))]"
      />
    {/each}
    {#if overflow > 0}
      <span
        class="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-medium leading-none text-tone-neutral ring-[1.5px] ring-[var(--thread-surface,hsl(var(--background)))]"
        >{m.integration_blocks_interactive_facepile_more({ count: overflow })}</span
      >
    {/if}
  </span>
{/if}
