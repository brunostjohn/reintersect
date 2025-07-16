<script lang="ts">
  import { type EmojiItem } from "@tiptap/extension-emoji";
  import { Command, type CommandRef } from "$lib/components/ui";
  import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
  import { emojiFrecency } from "./suggestion";

  interface Props {
    items: EmojiItem[];
    command: SuggestionProps["command"];
    query: SuggestionProps["query"];
  }

  const { items, command, query }: Props = $props();

  let commandRef: CommandRef = $state(null)!;

  const selectItem = (index: number) => {
    const item = items[index];

    if (item) {
      emojiFrecency.save({
        selectedId: item.name,
        searchQuery: query,
      });
      command({ name: item.name });
    }
  };

  const goDown = () => commandRef?.updateSelectedByItem(1);
  const goUp = () => commandRef?.updateSelectedByItem(-1);

  export const onKeyDown = (props: SuggestionKeyDownProps) => {
    if (props.event.key === "ArrowDown") {
      goDown();
      return true;
    }

    if (props.event.key === "ArrowUp") {
      goUp();
      return true;
    }

    if (props.event.key === "Enter") {
      props.event.preventDefault();
      props.event.stopPropagation();

      const index = commandRef?.getValidItems().findIndex((item) => "selected" in item.dataset);
      if (index !== -1) {
        selectItem(index);
      }

      return true;
    }

    return false;
  };
</script>

<Command.Root shouldFilter={false} class="max-h-fit w-fit border p-4" bind:commandRef>
  <Command.List class="h-fit max-h-40 max-w-96">
    <Command.Empty class="p-0">No emoji found.</Command.Empty>

    {#each emojiFrecency.sort( { results: $state.snapshot(items), searchQuery: query } ) as { emoji, shortcodes }, index (shortcodes[0])}
      <Command.Item onSelect={() => selectItem(index)}>
        <span>{emoji}</span>
        <p>:{shortcodes[0]}:</p>
      </Command.Item>
    {/each}
  </Command.List>
</Command.Root>
