<script lang="ts">
  import { cn } from "@reintersect/ui";

  interface Props {
    code: string;
    class?: string;
  }

  const { code, class: className }: Props = $props();

  const groups = $derived(
    code
      .split(/[\s-]+/)
      .filter((group) => group.length > 0)
      .map((group) => [...group]),
  );
</script>

<div class={cn("flex items-center gap-2", className)} role="group" aria-label="Device code {code}">
  {#each groups as group, groupIndex (groupIndex)}
    <div class="flex items-center">
      {#each group as character, characterIndex (characterIndex)}
        <span
          aria-hidden="true"
          class="relative flex h-11 w-9 items-center justify-center border-y border-r border-input font-mono text-lg font-medium uppercase tabular-nums first:rounded-l-md first:border-l last:rounded-r-md sm:w-10"
        >
          {character}
        </span>
      {/each}
    </div>
  {/each}
</div>
