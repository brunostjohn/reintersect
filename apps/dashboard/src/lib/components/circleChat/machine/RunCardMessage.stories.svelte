<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RunCardPlayground from "./RunCardPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Machine/Run card",
    component: RunCardPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Running, dark" args={{ run: "running", theme: "dark" }} />

<Story name="Running, light" args={{ run: "running", theme: "light" }} />

<Story name="Running, phone" args={{ run: "running", theme: "dark" }} globals={PHONE} />

<Story name="Succeeded, dark" args={{ run: "settled", theme: "dark" }} />

<Story name="Succeeded, light" args={{ run: "settled", theme: "light" }} />

<Story name="Succeeded, phone" args={{ run: "settled", theme: "dark" }} globals={PHONE} />

<Story name="Failed, dark" args={{ run: "failed", theme: "dark" }} />

<Story name="Failed, light" args={{ run: "failed", theme: "light" }} />

<Story name="Failed, phone" args={{ run: "failed", theme: "dark" }} globals={PHONE} />

<Story name="Waiting for an answer" args={{ run: "awaiting", theme: "dark" }} />

<Story name="Loading" args={{ run: "loading", theme: "dark" }} />

<Story name="Error" args={{ run: "error", theme: "dark" }} />

<Story name="Not visible to you" args={{ run: "unavailable", theme: "dark" }} />
