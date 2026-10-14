<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StackStatesPlayground from "./StackStatesPlayground.svelte";

  const { Story } = defineMeta({
    title: "Lab/Notifications/Stack",
    component: StackStatesPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="All states, light" args={{ variant: "sheet", theme: "light" }} />

<Story name="All states, dark" args={{ variant: "sheet", theme: "dark" }} />

<Story name="All states, phone" args={{ variant: "sheet", theme: "dark" }} globals={PHONE} />

<Story name="Updates in place" args={{ variant: "live", theme: "dark" }} />

<Story name="Collapsed" args={{ variant: "collapsed", theme: "dark" }} />

<Story name="Expanded" args={{ variant: "expanded", theme: "dark" }} />

<Story name="One item" args={{ variant: "one", theme: "dark" }} />

<Story name="Many items" args={{ variant: "many", theme: "dark" }} />

<Story name="Read" args={{ variant: "read", theme: "light" }} />

<Story name="Snoozed" args={{ variant: "snoozed", theme: "light" }} />

<Story name="Loading" args={{ variant: "loading", theme: "dark" }} />

<Story name="Empty" args={{ variant: "empty", theme: "dark" }} />

<Story name="Error" args={{ variant: "error", theme: "dark" }} />
