<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CreateCircle from "./CreateCircle.svelte";
  import CreateCirclePlayground from "./CreateCirclePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Create circle",
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Circle">
  <CreateCirclePlayground>
    <CreateCircle open />
  </CreateCirclePlayground>
</Story>

<Story name="External circle">
  <CreateCirclePlayground>
    <CreateCircle open external />
  </CreateCirclePlayground>
</Story>

<Story name="External circle on a phone" globals={phoneViewport}>
  <CreateCirclePlayground>
    <CreateCircle open external />
  </CreateCirclePlayground>
</Story>
