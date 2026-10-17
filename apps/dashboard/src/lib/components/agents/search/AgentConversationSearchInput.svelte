<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    value: string;
    placeholder: string;
    searching: boolean;
    class?: string;
  }

  let { value = $bindable(), placeholder, searching, class: className }: Props = $props();

  const clear = () => {
    value = "";
  };
</script>

<div
  class={cn(
    "flex h-10 items-center gap-2 rounded-lg border bg-background px-3 focus-within:ring-2 focus-within:ring-ring",
    className,
  )}
>
  {#if searching}
    <LoaderCircle class="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
  {:else}
    <Search class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  {/if}

  <input
    type="search"
    bind:value
    {placeholder}
    aria-label={placeholder}
    class="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm [&::-webkit-search-cancel-button]:appearance-none"
  >

  {#if value.length > 0}
    <button
      type="button"
      onclick={clear}
      aria-label={m.agents_search_clear()}
      class="flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <X class="size-3.5" aria-hidden="true" />
    </button>
  {/if}
</div>
