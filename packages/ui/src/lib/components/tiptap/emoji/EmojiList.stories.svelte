<script module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { emojis } from "@tiptap/extension-emoji";
  import { EmojiList } from "$lib/components/tiptap/emoji";
  import { TooltipProvider } from "$lib/components/ui/tooltip";

  const { Story } = defineMeta({
    title: "Editor/EmojiList",
    component: EmojiList,
    tags: ["autodocs"],
  });
</script>

<Story name="Default" asChild>
  <TooltipProvider> <EmojiList items={emojis} command={() => {}} query="" /> </TooltipProvider>
</Story>
