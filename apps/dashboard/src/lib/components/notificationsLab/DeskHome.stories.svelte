<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import OptionsPlayground from "./OptionsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Lab/Notifications/B Desk and Activity",
    component: OptionsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Activity, light" args={{ option: "activity", theme: "light" }} />

<Story name="Activity, dark" args={{ option: "activity", theme: "dark" }} />

<Story name="Activity, phone" args={{ option: "activity", theme: "dark" }} globals={PHONE} />

<Story name="Desk, light" args={{ option: "desk", theme: "light" }} />

<Story name="Desk, dark" args={{ option: "desk", theme: "dark" }} />

<Story name="Desk, phone" args={{ option: "desk", theme: "dark" }} globals={PHONE} />

<Story name="Activity, loading" args={{ option: "activity", status: "loading", theme: "dark" }} />

<Story name="Activity, empty" args={{ option: "activity", status: "empty", theme: "dark" }} />

<Story name="Activity, error" args={{ option: "activity", status: "error", theme: "light" }} />

<Story name="Desk, loading" args={{ option: "desk", status: "loading", theme: "dark" }} />

<Story name="Desk, empty" args={{ option: "desk", status: "empty", theme: "dark" }} />

<Story name="Desk, error" args={{ option: "desk", status: "error", theme: "light" }} />
