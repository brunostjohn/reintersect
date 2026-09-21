<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import LinearSearchStoryHarness from "./LinearSearchStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Linear/Issue Search",
    component: LinearSearchStoryHarness,
  });
</script>

<Story name="Loading" args={{ mode: "loading" }} />
<Story name="Error" args={{ mode: "error" }} />
<Story name="Empty" args={{ mode: "empty" }} />
<Story name="Populated" args={{ mode: "populated" }} />
<Story name="Assigned account workspace mismatch" args={{ mode: "mismatch" }} />
<Story name="Connect personal account" args={{ mode: "accountRequired" }} />
<Story name="Rate limit" args={{ mode: "cooldown" }} />
<Story name="Rate limit with cached results" args={{ mode: "cachedCooldown" }} />
