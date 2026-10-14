<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import OptionsPlayground from "./OptionsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Lab/Notifications/A Today",
    component: OptionsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Light" args={{ option: "today", theme: "light" }} />

<Story name="Dark" args={{ option: "today", theme: "dark" }} />

<Story name="Phone" args={{ option: "today", theme: "dark" }} globals={PHONE} />

<Story name="Loading" args={{ option: "today", status: "loading", theme: "dark" }} />

<Story name="Empty" args={{ option: "today", status: "empty", theme: "dark" }} />

<Story name="Error" args={{ option: "today", status: "error", theme: "light" }} />
