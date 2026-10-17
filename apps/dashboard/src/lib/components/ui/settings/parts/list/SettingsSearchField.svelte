<script lang="ts">
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";

  interface Props {
    value: string;
    placeholder: string;
    class?: string;
  }

  let { value = $bindable(), placeholder, class: className }: Props = $props();

  let input = $state<HTMLInputElement | null>(null);

  const isTyping = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

  const focusOnSlash = (event: KeyboardEvent) => {
    if (event.key !== "/" || isTyping(event.target)) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    event.preventDefault();
    input?.focus();
  };

  const clear = () => {
    value = "";
    input?.focus();
  };

  const clearOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || value.length === 0) return;

    event.preventDefault();
    value = "";
  };
</script>

<svelte:window onkeydown={focusOnSlash} />

<div
  class={cn(
    "flex h-9 min-w-0 items-center gap-2 rounded-md border border-border/70 px-2.5 transition-colors hover:border-border focus-within:border-border focus-within:ring-2 focus-within:ring-ring @[36rem]/settings-toolbar:h-8",
    className,
  )}
>
  <Search class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
  <input
    bind:this={input}
    bind:value
    type="search"
    {placeholder}
    aria-label={placeholder}
    maxlength={SEARCH_TERM_MAX_LENGTH}
    autocomplete="off"
    spellcheck={false}
    class="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-[13px] [&::-webkit-search-cancel-button]:appearance-none"
    onkeydown={clearOnEscape}
  >
  {#if value.length > 0}
    <button
      type="button"
      onclick={clear}
      aria-label={m.common_actions_clear_search()}
      class="flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <X class="size-3.5" aria-hidden="true" />
    </button>
  {/if}
</div>
