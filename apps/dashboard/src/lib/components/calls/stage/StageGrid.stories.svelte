<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StageGridPlayground from "./StageGridPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Stage grid",
    component: StageGridPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Alone" args={{ count: 1 }} />
<Story name="Two people" args={{ count: 2 }} />
<Story name="Four people" args={{ count: 4, speakingIndex: 2 }} />
<Story name="Seven people" args={{ count: 7 }} />
<Story name="Twelve people" args={{ count: 12 }} />
<Story name="Seventeen people" args={{ count: 17, speakingIndex: 15 }} />
