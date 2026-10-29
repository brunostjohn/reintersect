<script lang="ts">
  import type { StoryMessageRunProps } from "#svelte/nodes/story/types.ts";

  const { attrs }: StoryMessageRunProps = $props();
</script>

<div
  class="flex flex-col gap-1.5 rounded-xl bg-muted/50 px-4 py-3 text-[13px]"
  data-message-run-stub={attrs.source.kind}
>
  <span class="font-medium text-foreground">{attrs.source.kind}</span>
  {#each attrs.messageIds as messageId (messageId)}
    <span class="text-muted-foreground">{messageId}</span>
  {/each}
</div>
