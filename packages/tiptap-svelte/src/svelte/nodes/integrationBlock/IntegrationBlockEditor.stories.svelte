<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import IntegrationBlockEditorStoryHarness from "#svelte/nodes/integrationBlock/stories/IntegrationBlockEditorStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Integration block/In a post",
    component: IntegrationBlockEditorStoryHarness,
  });
</script>

<Story name="Editing a post" />
<Story name="Read-only editor" args={{ editable: false }} />
