<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TurnHeadRowPlayground from "./TurnHeadRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Turn head",
    component: TurnHeadRowPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading" args={{ span: "loading" }} />

<Story name="Error" args={{ span: "error" }} />

<Story name="Empty" args={{ span: "empty" }} />

<Story name="Populated" args={{ span: "populated" }} />
