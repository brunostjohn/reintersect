<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    count?: string;
    filter?: Snippet;
    search: Snippet;
  }

  const { count, filter, search }: Props = $props();
</script>

<div class="@container/settings-toolbar">
  <div
    class="flex flex-wrap items-center gap-x-2 gap-y-3 @[36rem]/settings-toolbar:flex-nowrap"
    data-settings-toolbar=""
  >
    <p
      class="mr-auto h-5 min-w-0 truncate text-[13px] leading-5 text-muted-foreground tabular-nums"
      aria-live="polite"
    >
      {count ?? ""}
    </p>
    {@render filter?.()}
    <div
      class="order-last w-full @[36rem]/settings-toolbar:order-none @[36rem]/settings-toolbar:w-64"
    >
      {@render search()}
    </div>
  </div>
</div>
