<script module lang="ts">
  import type { EmojiItem } from "@tiptap/extension-emoji";
  import type { CustomEmojiRecord } from "#svelte/nodes/customEmoji/adapter.ts";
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

  const emojiImage = (fill: string, glyph: string) =>
    `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${fill}"/><text x="32" y="44" font-size="32" text-anchor="middle" fill="white">${glyph}</text></svg>`,
    )}`;

  const SHIPIT: CustomEmojiRecord = {
    id: "emoji-shipit",
    name: "shipit",
    aliases: ["sail", "launch"],
    teamId: null,
    src: emojiImage("#0f766e", "⛵"),
    srcset: undefined,
    animated: false,
    colourMap: null,
    meaning: null,
    caption: null,
    addedByMemberId: null,
    createdAt: 0,
    deletedAt: null,
  };

  const SAILBOAT: CustomEmojiRecord = {
    ...SHIPIT,
    id: "emoji-sailboat",
    name: "sailboat",
    aliases: [],
    src: emojiImage("#1d4ed8", "~"),
  };

  const aliasItems: EmojiSuggestionItem[] = [
    { kind: "custom", record: SAILBOAT, sourceLabel: "Acme" },
    { kind: "custom", record: SHIPIT, sourceLabel: "Acme", viaAlias: "sail" },
    standardItem({ name: "sailboat", shortcodes: ["sailboat"], tags: [], emoji: "⛵" }),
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

<Story name="Custom emoji via alias">
  {#if editor}
    <EmojiList
      {editor}
      items={aliasItems}
      range={{ from: 1, to: 2 }}
      query="sail"
      command={() => undefined}
    />
  {/if}
</Story>

<Story name="Empty">
  {#if editor}
    <EmojiList {editor} items={[]} range={{ from: 1, to: 2 }} query="" command={() => undefined} />
  {/if}
</Story>
