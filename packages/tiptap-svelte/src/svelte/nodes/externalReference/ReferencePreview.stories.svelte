<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReferenceStoryHarness from "./ReferenceStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/GitHub/Reference Preview",
    component: ReferenceStoryHarness,
  });
</script>

<Story name="Populated" args={{ mode: "populated" }} />
<Story name="Loading" args={{ mode: "loading" }} />
<Story name="Error with retry" args={{ mode: "error" }} />
<Story name="Empty or inaccessible" args={{ mode: "empty" }} />
<Story name="Disconnected" args={{ mode: "disconnected" }} />
<Story name="Rate limited" args={{ mode: "cooldown" }} />
