<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import OptionsPlayground from "./OptionsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Lab/Notifications/F Pinned and river",
    component: OptionsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Light" args={{ option: "river", theme: "light" }} />

<Story name="Dark" args={{ option: "river", theme: "dark" }} />

<Story name="Phone" args={{ option: "river", theme: "dark" }} globals={PHONE} />

<Story name="Loading" args={{ option: "river", status: "loading", theme: "dark" }} />

<Story name="Empty" args={{ option: "river", status: "empty", theme: "dark" }} />

<Story name="Error" args={{ option: "river", status: "error", theme: "light" }} />
