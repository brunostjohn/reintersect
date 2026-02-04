<script lang="ts">
  import { Separator } from "@reintersect/ui";
  import type { Snippet } from "svelte";

  interface Props {
    title?: string;
    description?: string;
    children?: Snippet;
    inModal?: boolean;
  }

  const { title, description, children, inModal = false }: Props = $props();
</script>

<div
  class={inModal
    ? "max-h-full space-y-6 overflow-y-auto p-4"
    : "mx-auto h-full max-w-screen-lg space-y-6 px-8 pt-8 2xl:px-0"}
>
  <div>
    {#if title}
      <h3 class="text-lg font-medium">{title}</h3>
    {/if}
    {#if description}
      <p class="text-sm text-muted-foreground">{description}</p>
    {/if}
  </div>
  <Separator />
  {@render children?.()}
</div>
