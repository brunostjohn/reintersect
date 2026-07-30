<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { toast } from "svelte-sonner";
  import EmojiPicker from "#lib/components/emojiPicker/EmojiPicker.svelte";
  import { Button, Popover, Toaster, Tooltip } from "#lib/components/ui/index.js";

  const { Story } = defineMeta({
    title: "EmojiPicker",
    component: EmojiPicker,
    tags: ["autodocs"],
  });
</script>

<script lang="ts">
  let open = $state(true);
</script>

<Story name="Default" asChild>
  <Tooltip.Provider> <EmojiPicker /> </Tooltip.Provider>
</Story>

<Story name="In Card" asChild>
  <Tooltip.Provider> <EmojiPicker renderInCard /> </Tooltip.Provider>
</Story>

<Story name="In Popover" asChild>
  <Toaster />
  <Tooltip.Provider delayDuration={700}>
    <Popover.Root bind:open>
      <Popover.Trigger>
        {#snippet child({ props })}
          <Button {...props}>Open</Button>
        {/snippet}
      </Popover.Trigger>
      <Popover.Content class="w-fit p-0" align="start">
        <EmojiPicker
          onSelect={(emoji) => {
            open = false;
            toast.success(`Selected ${emoji.name}, ${emoji.skins[0].native}`);
          }}
        />
      </Popover.Content>
    </Popover.Root>
  </Tooltip.Provider>
</Story>
