<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import OptionsPlayground from "./OptionsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Lab/Notifications/D Circle rooms",
    component: OptionsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Light" args={{ option: "rooms", theme: "light" }} />

<Story name="Dark" args={{ option: "rooms", theme: "dark" }} />

<Story name="Phone" args={{ option: "rooms", theme: "dark" }} globals={PHONE} />

<Story name="Loading" args={{ option: "rooms", status: "loading", theme: "dark" }} />

<Story name="Empty" args={{ option: "rooms", status: "empty", theme: "dark" }} />

<Story name="Error" args={{ option: "rooms", status: "error", theme: "light" }} />
