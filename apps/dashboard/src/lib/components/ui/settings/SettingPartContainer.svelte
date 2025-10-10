<script lang="ts">
  import { Separator } from "@reintersect/ui";
  import type { Snippet } from "svelte";

  interface Props {
    title?: string;
    description?: string;
    children?: Snippet;
  }

  const { title, description, children }: Props = $props();
</script>

<div class="mx-auto h-full max-w-screen-lg space-y-6 pt-8">
  <div>
    {#if title}
      <h3 class="text-lg font-medium">{title}</h3>
    {/if}
    {#if description}
      <p class="text-muted-foreground text-sm">{description}</p>
    {/if}
  </div>
  <Separator />
  {@render children?.()}
</div>
