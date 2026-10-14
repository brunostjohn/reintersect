<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import OptionsPlayground from "./OptionsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Lab/Notifications/C My loop",
    component: OptionsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Light" args={{ option: "loop", theme: "light" }} />

<Story name="Dark" args={{ option: "loop", theme: "dark" }} />

<Story name="Phone" args={{ option: "loop", theme: "dark" }} globals={PHONE} />

<Story name="Loading" args={{ option: "loop", status: "loading", theme: "dark" }} />

<Story name="Empty" args={{ option: "loop", status: "empty", theme: "dark" }} />

<Story name="Error" args={{ option: "loop", status: "error", theme: "light" }} />
