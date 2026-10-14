<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HomeReadPlayground from "./HomeReadPlayground.svelte";

  const { Story } = defineMeta({
    title: "Lab/Notifications/v2/Home",
    component: HomeReadPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Away, dark" args={{ story: "away", theme: "dark" }} />

<Story name="Since you last looked, light" args={{ story: "since", theme: "light" }} />

<Story name="Nothing changed" args={{ story: "nothing", theme: "dark" }} />

<Story name="Phone" args={{ story: "since", theme: "dark" }} globals={PHONE} />

<Story name="Away, light" args={{ story: "away", theme: "light" }} />

<Story name="Since you last looked, dark" args={{ story: "since", theme: "dark" }} />

<Story name="Away, phone" args={{ story: "away", theme: "dark" }} globals={PHONE} />

<Story name="Loading" args={{ story: "since", status: "loading", theme: "dark" }} />

<Story name="Error" args={{ story: "since", status: "error", theme: "light" }} />
