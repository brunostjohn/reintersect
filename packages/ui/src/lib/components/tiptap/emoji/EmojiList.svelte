<script lang="ts">
  import type { EmojiItem } from "@tiptap/extension-emoji";
  import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
  import type { Command as CommandPrimitive } from "bits-ui";
  import { emojiFrecency } from "$lib/components/tiptap/emoji/suggestion";
  import { Command } from "$lib/components/ui";

  interface Props {
    items: EmojiItem[];
    command: SuggestionProps["command"];
    query: SuggestionProps["query"];
    maxResults?: number;
  }

  const { items, command, query, maxResults = 20 }: Props = $props();

  let commandRef: CommandPrimitive.Root = $state(null)!;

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

    if (props.event.key === "Enter" || props.event.key === "Tab") {
      props.event.preventDefault();
      props.event.stopPropagation();

      const item = commandRef?.getValidItems().find((item) => "selected" in item.dataset);
      if (item) {
        item.click();
      }

      return true;
    }

    return false;
  };
</script>

<Command.Root shouldFilter={false} class="max-h-fit w-fit border p-4" bind:commandRef>
  <Command.List class="h-fit max-h-40 max-w-96">
    <Command.Empty class="p-0">No emoji found.</Command.Empty>

    {#each emojiFrecency
      .sort({ results: $state.snapshot(items), searchQuery: query })
      .slice(0, maxResults) as { emoji, shortcodes }, index (shortcodes[0])}
      <Command.Item onSelect={() => selectItem(index)}>
        <span>{emoji}</span>
        <p>:{shortcodes[0]}:</p>
      </Command.Item>
    {/each}
  </Command.List>
</Command.Root>
