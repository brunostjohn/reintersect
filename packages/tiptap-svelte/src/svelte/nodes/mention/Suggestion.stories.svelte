<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SuggestionStoryHarness from "./SuggestionStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Mention Suggestions",
    component: SuggestionStoryHarness,
  });
</script>

<Story name="Loading" args={{ mode: "loading" }} />
<Story name="Error" args={{ mode: "error" }} />
<Story name="Empty" args={{ mode: "empty" }} />
<Story name="Populated" args={{ mode: "populated" }} />
