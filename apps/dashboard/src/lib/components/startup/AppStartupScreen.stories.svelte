<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppStartupProviderPlayground from "./AppStartupProviderPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Startup",
    component: AppStartupProviderPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Cached data" args={{ scenario: "cached" }} />
<Story name="Loading" args={{ scenario: "loading" }} />
<Story name="Empty workspace" args={{ scenario: "empty" }} />
<Story name="Populated workspace" args={{ scenario: "populated" }} />
<Story name="Query error release" args={{ scenario: "error" }} />
