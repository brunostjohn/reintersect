<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import EmojiPicker from "./EmojiPicker.svelte";
  import emojis from "./emojiData.json" with { type: "json" };
  import { Tooltip } from "../ui";

  const { Story } = defineMeta({
    title: "EmojiPicker",
    component: EmojiPicker,
    tags: ["autodocs"],
  });
</script>

<Story name="Default" asChild>
  <Tooltip.Provider>
    <EmojiPicker {emojis} renderInCard />
  </Tooltip.Provider>
</Story>
