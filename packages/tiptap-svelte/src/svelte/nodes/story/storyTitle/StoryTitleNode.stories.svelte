<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StoryNodesHarness from "#svelte/nodes/story/StoryNodesHarness.svelte";
  import { storyDocument, storyTitleNode } from "#svelte/nodes/story/storiesFixtures.ts";
  import StoryTitleNode from "./StoryTitleNode.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Title",
    component: StoryTitleNode,
  });

  const LONG_TITLE =
    "Moving every customer from the legacy billing system to usage-based pricing before the Series A data room opens";
</script>

{#snippet frame(emoji: string | null, title: string, emojiFrame: "bare" | "boxed" = "bare")}
  <div class="tiptapEditor w-full max-w-2xl bg-background p-6 text-foreground">
    <StoryTitleNode {emoji} {emojiFrame} empty={title === ""}>{title}</StoryTitleNode>
  </div>
{/snippet}

<Story name="Bare emoji">{@render frame("🚀", "Mobile app launch")}</Story>

<Story name="Boxed emoji">{@render frame("🚀", "Mobile app launch", "boxed")}</Story>

<Story name="Empty title">{@render frame("🚀", "")}</Story>

<Story name="Long title wrapping">{@render frame("💳", LONG_TITLE)}</Story>

<Story name="Long title wrapping, boxed emoji">{@render frame("💳", LONG_TITLE, "boxed")}</Story>

<Story name="No emoji">{@render frame(null, "Mobile app launch")}</Story>

<Story name="Live editor">
  <StoryNodesHarness content={storyDocument(storyTitleNode("Mobile app launch"))} />
</Story>

<Story name="Live editor, empty title, no emoji">
  <StoryNodesHarness content={storyDocument(storyTitleNode("", null))} mode="live" />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  {@render frame("🚀", "Mobile app launch")}
  {@render frame("🚀", "Mobile app launch", "boxed")}
  {@render frame("🚀", "")}
</Story>
