<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import OptionsPlayground from "./OptionsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Lab/Notifications/E Catch-up brief",
    component: OptionsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Light" args={{ option: "brief", theme: "light" }} />

<Story name="Dark" args={{ option: "brief", theme: "dark" }} />

<Story name="Phone" args={{ option: "brief", theme: "dark" }} globals={PHONE} />

<Story name="Loading" args={{ option: "brief", status: "loading", theme: "dark" }} />

<Story name="Empty" args={{ option: "brief", status: "empty", theme: "dark" }} />

<Story name="Error" args={{ option: "brief", status: "error", theme: "light" }} />
