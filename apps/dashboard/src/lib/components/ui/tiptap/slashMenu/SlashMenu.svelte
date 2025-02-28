<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
  import type { Writable } from "svelte/store";
  import { onMount, type Component } from "svelte";
  import type { Range } from "@tiptap/core";

  interface Props {
    editor: Editor;
    items: Writable<
      {
        title: string;
        description: string;
        icon: Component;
        command: (props: { editor: Editor; range: Range }) => void;
      }[]
    >;
    range: Writable<Range>;
    query: Writable<string>;
  }

  const { editor, items: itemsStore, range: rangeStore, query: queryStore }: Props = $props();
  const items = $derived($itemsStore);
  const range = $derived($rangeStore);
  const query = $derived($queryStore);

  let activeIndex = $state<number | null>(null);

  onMount(() => {
    if (items.length > 0) {
      activeIndex = 0;
    }
  });

  export const onKeyDown = (props: SuggestionKeyDownProps) => {
    if (props.event.key === "Escape") {
      props.event.preventDefault();
      return true;
    }

    if (props.event.key === "ArrowDown") {
      props.event.preventDefault();

      if (activeIndex === null) {
        activeIndex = 0;
      } else {
        activeIndex = activeIndex + 1;
      }

      if (activeIndex >= items.length) {
        activeIndex = items.length - 1;
      }

      return true;
    }

    if (props.event.key === "ArrowUp") {
      props.event.preventDefault();

      if (activeIndex === null) {
        activeIndex = items.length - 1;
      } else {
        activeIndex = activeIndex - 1;
      }

      if (activeIndex < 0) {
        activeIndex = 0;
      }

      return true;
    }

    if (props.event.key === "Enter") {
      props.event.preventDefault();
      items[activeIndex ?? 0].command({ editor, range });
      return true;
    }

    if (query.trim() !== "") {
      activeIndex = 0;
    }

    return false;
  };

  const createCommand = (item: { command: (props: { editor: Editor; range: Range }) => void }) => {
    return () => item.command({ editor, range });
  };
</script>

<div
  class="group rounded-xl border border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-2 text-primary backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
>
  {#each items as item, index (item.title)}
    <button
      class="flex w-full items-center gap-3 rounded-md p-2 hover:bg-muted/50 data-[active=true]:bg-muted/50"
      onclick={createCommand(item)}
      data-active={activeIndex === index}
    >
      <div class="align-center flex aspect-square items-center rounded-md bg-muted p-2">
        <item.icon class="size-6" />
      </div>
      <div class="flex flex-col text-left">
        <p class="text-base font-semibold">{item.title}</p>
        <p class="text-xs text-muted-foreground">{item.description}</p>
      </div>
    </button>
  {/each}
</div>
