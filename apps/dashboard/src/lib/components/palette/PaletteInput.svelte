<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Search from "@lucide/svelte/icons/search";
  import { m } from "@reintersect/copy/messages";
  import { Command } from "@reintersect/ui";
  import { paletteState } from "./paletteState.svelte";

  interface Props {
    loading: boolean;
    onClose?: () => void;
  }

  const { loading, onClose }: Props = $props();

  const focusOnMount = (node: HTMLInputElement) => {
    node.focus({ preventScroll: true });
  };
</script>

<div class="flex w-full shrink-0 items-center gap-3 border-b border-card-foreground/10 px-4">
  {#if loading}
    <LoaderCircle aria-hidden="true" class="size-5 shrink-0 animate-spin text-muted-foreground" />
  {:else}
    <Search aria-hidden="true" class="size-5 shrink-0 text-muted-foreground" />
  {/if}
  <Command.Input renderNothing>
    {#snippet child({ props })}
      <input
        {...props}
        {@attach focusOnMount}
        onkeydown={(event) => {
          if (event.key === "Home" || event.key === "End") event.stopPropagation();
        }}
        type="text"
        aria-label={m.common_actions_search()}
        autocomplete="off"
        spellcheck="false"
        enterkeyhint="go"
        class="h-14 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        placeholder={m.palette_input_placeholder()}
        bind:value={paletteState.query}
      >
    {/snippet}
  </Command.Input>
  {#if onClose}
    <button
      type="button"
      class="-mr-2 h-10 shrink-0 rounded-md px-2 text-sm text-muted-foreground active:bg-muted/50"
      onclick={onClose}
    >
      {m.common_actions_cancel()}
    </button>
  {/if}
</div>
