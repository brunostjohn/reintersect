<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    text: string;
    children?: Snippet;
  }

  const { text, children }: Props = $props();
</script>

<div class="flex flex-col gap-4">
  <div class="flex items-center gap-2 align-middle">
    <p class="text-muted-foreground w-fit min-w-fit text-sm font-semibold uppercase">{text}</p>
    <div aria-hidden="true" class="bg-border h-px w-full"></div>
  </div>
  <div class="flex flex-col gap-6">
    {@render children?.()}
  </div>
</div>
