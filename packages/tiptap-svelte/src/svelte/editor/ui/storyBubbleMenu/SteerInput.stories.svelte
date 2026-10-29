<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SteerInput from "./SteerInput.svelte";
  import SteerInputStoryHarness from "./SteerInputStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Editor/Steer input",
    component: SteerInput,
  });
</script>

<Story name="Empty">
  <SteerInputStoryHarness />
</Story>

<Story name="Typed">
  <SteerInputStoryHarness defaultInstruction="Make it shorter and keep the date" />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <SteerInputStoryHarness />
  <SteerInputStoryHarness defaultInstruction="Make it shorter and keep the date" />
</Story>
