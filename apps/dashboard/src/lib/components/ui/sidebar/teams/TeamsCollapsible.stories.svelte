<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TeamsCollapsiblePlayground from "./TeamsCollapsiblePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Circles",
    component: TeamsCollapsiblePlayground,
  });
</script>

<Story name="Unread, activity, read, and muted" />
<Story
  name="Mobile circle drawers"
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
/>
<Story name="Scrollable circles" args={{ scrollable: true }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
