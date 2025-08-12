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
    <p class="w-fit min-w-fit text-sm font-semibold uppercase text-muted-foreground">{text}</p>
    <div aria-hidden="true" class="h-px w-full bg-border"></div>
  </div>
  <div class="flex flex-col gap-6">
    {@render children?.()}
  </div>
</div>
