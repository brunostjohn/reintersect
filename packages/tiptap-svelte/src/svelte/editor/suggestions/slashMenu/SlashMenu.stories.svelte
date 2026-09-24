<script module lang="ts">
  import Circle from "@lucide/svelte/icons/circle";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { onMount } from "svelte";
  import SlashMenu from "./SlashMenu.svelte";

  const { Story } = defineMeta({ title: "Tiptap/Slash Suggestions" });
</script>

<script lang="ts">
  let editor = $state<Editor>();
  let selected = $state("");
  const items = [
    "Heading 1",
    "Heading 2",
    "Heading 3",
    "Quote",
    "List",
    "Numbered List",
    "Code Block",
    "Divider",
  ].map((title) => ({
    title,
    description: "",
    alias: [],
    icon: Circle,
    command: () => {
      selected = title;
    },
  }));

  onMount(() => {
    const instance = new Editor({ extensions: [StarterKit] });
    editor = instance;
    return () => instance.destroy();
  });
</script>

<Story name="Populated">
  {#if editor}
    <div class="space-y-3 p-4">
      <SlashMenu
        {editor}
        {items}
        range={{ from: 1, to: 2 }}
        menuLabel="Formatting"
        onNoResultsSelect={() => { selected = "Dismissed"; }}
      />
      <p role="status">{selected || "No selection"}</p>
    </div>
  {/if}
</Story>

<Story name="Empty">
  {#if editor}
    <SlashMenu
      {editor}
      items={[]}
      range={{ from: 1, to: 2 }}
      menuLabel="Formatting"
      onNoResultsSelect={() => { selected = "Dismissed"; }}
    />
  {/if}
</Story>
