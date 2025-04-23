<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    text: string;
    children: Snippet;
  }

  const { text, children }: Props = $props();
</script>

<div class="flex flex-col gap-4">
  <div class="flex items-center gap-2 align-middle">
    <p class="text-sm font-semibold uppercase text-muted-foreground">{text}</p>
    <div aria-hidden="true" class="h-px w-full bg-border"></div>
  </div>
  <div class="flex flex-col gap-4">
    {@render children()}
  </div>
</div>
