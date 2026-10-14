<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ActivityViewportPlayground from "./ActivityViewportPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Offscreen activity",
    component: ActivityViewportPlayground,
  });
</script>

<Story name="Unread and ambient" />
<Story name="Ambient only" args={{ state: "ambient" }} />
<Story name="Phone, activity just past the fold" args={{ state: "fold", frame: "phone" }} />
<Story name="Empty" args={{ state: "empty" }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Light mode" parameters={{ darkMode: { current: "light" } }} />
<Story name="Dark mode" parameters={{ darkMode: { current: "dark" } }} />
