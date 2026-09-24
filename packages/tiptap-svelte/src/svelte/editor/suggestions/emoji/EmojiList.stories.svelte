<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import EmojiList from "./EmojiList.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Emoji Suggestions",
    component: EmojiList,
    args: { command: () => undefined, query: "" },
  });
</script>

<Story
  name="Populated"
  args={{ items: [
  { name: "smile", shortcodes: ["smile"], tags: [], emoji: "😄" },
  { name: "heart", shortcodes: ["heart"], tags: [], emoji: "❤️" },
  { name: "tada", shortcodes: ["tada"], tags: [], emoji: "🎉" },
] }}
/>
<Story name="Empty" args={{ items: [] }} />
