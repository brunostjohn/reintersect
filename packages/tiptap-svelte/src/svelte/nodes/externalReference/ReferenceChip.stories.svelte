<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReferenceChipStoryHarness from "./ReferenceChipStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/References/Reference Chip",
    component: ReferenceChipStoryHarness,
  });
</script>

<Story name="Loading" args={{ mode: "loading" }} />
<Story name="Fetching" args={{ mode: "fetching" }} />
<Story name="Ready" args={{ mode: "ready" }} />
<Story name="Placeholder" args={{ mode: "placeholder" }} />
<Story name="Removed" args={{ mode: "removed" }} />
<Story name="Rate limited" args={{ mode: "rateLimited" }} />
<Story name="Disconnected" args={{ mode: "disconnected" }} />
<Story name="Temporarily unavailable" args={{ mode: "unavailable" }} />
<Story name="Inaccessible" args={{ mode: "inaccessible" }} />
<Story name="Editable with actions" args={{ mode: "ready", editable: true }} />
