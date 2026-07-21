<script lang="ts">
  import type { Snippet } from "svelte";
  import { Separator } from "@reintersect/ui";

  interface Props {
    title?: string;
    description?: string;
    actions?: Snippet;
    children?: Snippet;
    inModal?: boolean;
  }

  const { title, description, actions, children, inModal = false }: Props = $props();
</script>

<div
  class={inModal
    ? "max-h-full space-y-6 overflow-y-auto p-4"
    : "mx-auto h-full max-w-screen-lg space-y-6 px-4 pt-6 sm:px-8 lg:pt-8 2xl:px-0"}
>
  <div class="flex items-start justify-between gap-4">
    <div class="min-w-0">
      {#if title}
        <h3 class="text-lg font-medium">{title}</h3>
      {/if}
      {#if description}
        <p class="text-sm text-muted-foreground">{description}</p>
      {/if}
    </div>
    {#if actions}
      <div class="shrink-0">{@render actions()}</div>
    {/if}
  </div>
  <Separator />
  {@render children?.()}
</div>
