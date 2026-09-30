<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TeamWrapperPlayground from "./TeamWrapperPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Circle wrapper",
    component: TeamWrapperPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
<Story name="Cached circle" args={{ state: "cached" }} />
<Story name="Populated" args={{ state: "populated" }} />
<Story name="Bookmarked" args={{ state: "bookmarked" }} />
<Story name="Detail error with cached data" args={{ state: "detail-error-with-data" }} />
