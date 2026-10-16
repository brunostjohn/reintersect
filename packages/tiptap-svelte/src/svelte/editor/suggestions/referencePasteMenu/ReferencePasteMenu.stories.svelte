<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReferencePasteMenuStoryHarness from "./ReferencePasteMenuStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/References/Paste menu",
    component: ReferencePasteMenuStoryHarness,
  });
</script>

<Story name="Loading" args={{ mode: "loading" }} />
<Story name="Title ready" args={{ mode: "ready" }} />
<Story name="Lookup failed" args={{ mode: "unavailable" }} />
<Story name="Needs a lookup first" args={{ mode: "unresolved" }} />
<Story name="Call link on its own line" args={{ mode: "unresolved", preferred: "block" }} />
<Story
  name="Phone sheet"
  args={{ mode: "ready", sheet: true }}
  globals={{ viewport: { value: "390-844" } }}
/>
<Story
  name="Phone sheet with block first"
  args={{ mode: "unresolved", sheet: true, preferred: "block" }}
  globals={{ viewport: { value: "390-844" } }}
/>
<Story name="App reference" args={{ mode: "ready", app: true }} />
<Story name="App reference still loading" args={{ mode: "loading", app: true }} />
<Story
  name="App reference on a phone"
  args={{ mode: "ready", app: true, sheet: true }}
  globals={{ viewport: { value: "390-844" } }}
/>
