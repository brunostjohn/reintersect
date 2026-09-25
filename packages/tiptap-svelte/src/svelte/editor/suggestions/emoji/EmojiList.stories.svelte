<script module lang="ts">
  import type { EmojiItem } from "@tiptap/extension-emoji";
  import type { EmojiSuggestionItem } from "./emojiSuggestionItems";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { onMount } from "svelte";
  import EmojiList from "./EmojiList.svelte";

  const { Story } = defineMeta({ title: "Tiptap/Emoji Suggestions" });

  const standardItem = (item: EmojiItem): EmojiSuggestionItem => ({ kind: "standard", item });

  const items = [
    standardItem({ name: "smile", shortcodes: ["smile"], tags: [], emoji: "😄" }),
    standardItem({ name: "heart", shortcodes: ["heart"], tags: [], emoji: "❤️" }),
    standardItem({ name: "tada", shortcodes: ["tada"], tags: [], emoji: "🎉" }),
  ];
</script>

<script lang="ts">
  let editor = $state<Editor>();

  onMount(() => {
    const instance = new Editor({ extensions: [StarterKit] });
    editor = instance;
    return () => instance.destroy();
  });
</script>

<Story name="Populated">
  {#if editor}
    <EmojiList {editor} {items} range={{ from: 1, to: 2 }} query="" command={() => undefined} />
  {/if}
</Story>

<Story name="Empty">
  {#if editor}
    <EmojiList {editor} items={[]} range={{ from: 1, to: 2 }} query="" command={() => undefined} />
  {/if}
</Story>
