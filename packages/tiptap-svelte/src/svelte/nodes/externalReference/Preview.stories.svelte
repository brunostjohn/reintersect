<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PreviewStoryHarness from "./PreviewStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Linear/Issue Preview",
    component: PreviewStoryHarness,
  });
</script>

<Story name="Loading" args={{ mode: "loading" }} />
<Story name="Error" args={{ mode: "error" }} />
<Story name="Empty or inaccessible" args={{ mode: "empty" }} />
<Story name="Populated" args={{ mode: "populated" }} />
<Story name="Rate limit" args={{ mode: "cooldown" }} />
<Story name="Rate limit with cached details" args={{ mode: "cachedCooldown" }} />
