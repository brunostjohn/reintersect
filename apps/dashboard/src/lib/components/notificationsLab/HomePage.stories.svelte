<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HomePlayground from "./HomePlayground.svelte";

  const { Story } = defineMeta({
    title: "Lab/Notifications/Home",
    component: HomePlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Catch-up, then Today" args={{ story: "catchUp", theme: "dark" }} />

<Story name="Moves up when it needs you" args={{ story: "movesUp", theme: "dark" }} />

<Story name="Phone" args={{ story: "today", theme: "dark" }} globals={PHONE} />

<Story name="Sidebar badge" args={{ story: "badge", theme: "dark" }} />

<Story name="Today, light" args={{ story: "today", theme: "light" }} />

<Story name="Today, dark" args={{ story: "today", theme: "dark" }} />

<Story name="Catch-up, light" args={{ story: "catchUp", theme: "light" }} />

<Story name="Catch-up, phone" args={{ story: "catchUp", theme: "dark" }} globals={PHONE} />

<Story name="Sidebar badge, light" args={{ story: "badge", theme: "light" }} />

<Story name="Loading" args={{ story: "today", status: "loading", theme: "dark" }} />

<Story name="Empty" args={{ story: "today", status: "empty", theme: "dark" }} />

<Story name="Error" args={{ story: "today", status: "error", theme: "light" }} />
