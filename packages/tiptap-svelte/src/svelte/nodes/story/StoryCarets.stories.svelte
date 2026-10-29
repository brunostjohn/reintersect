<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StoryCaretsHarness from "./StoryCaretsHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Carets",
    component: StoryCaretsHarness,
  });
</script>

<Story name="Agent writing" args={{ scene: "agentWriting" }} />

<Story name="Member with avatar" args={{ scene: "memberAvatar" }} />

<Story name="Member avatar fallback" args={{ scene: "memberFallback" }} />

<Story name="Member selection" args={{ scene: "memberSelection" }} />

<Story
  name="Member selection light"
  args={{ scene: "memberSelection" }}
  parameters={{ darkMode: { current: "light" } }}
/>

<Story
  name="Agent writing light"
  args={{ scene: "agentWriting" }}
  parameters={{ darkMode: { current: "light" } }}
/>
