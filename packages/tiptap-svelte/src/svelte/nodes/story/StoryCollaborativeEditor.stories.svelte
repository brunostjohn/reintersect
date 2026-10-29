<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StoryCollaborativeEditorHarness from "./StoryCollaborativeEditorHarness.svelte";
  import { FULL_STORY } from "./storiesFixtures.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Collaborative editor",
    component: StoryCollaborativeEditorHarness,
  });
</script>

<Story name="Two editors" args={{ content: FULL_STORY, mode: "live" }} />

<Story name="Offline" args={{ content: FULL_STORY, mode: "offline" }} />

<Story name="Read only viewer" args={{ content: FULL_STORY, mode: "readOnly" }} />

<Story
  name="Light mode"
  args={{ content: FULL_STORY, mode: "live" }}
  parameters={{ darkMode: { current: "light" } }}
/>
