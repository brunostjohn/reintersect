<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GatePicker from "./GatePicker.svelte";
  import GatePickerStoryHarness from "./GatePickerStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Editor/Make private picker",
    component: GatePicker,
  });
</script>

<Story name="Populated">
  <GatePickerStoryHarness />
</Story>

<Story name="Loading">
  <GatePickerStoryHarness result="loading" />
</Story>

<Story name="Error">
  <GatePickerStoryHarness result="error" />
</Story>

<Story name="Empty">
  <GatePickerStoryHarness result="empty" />
</Story>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }}>
  <GatePickerStoryHarness />
  <GatePickerStoryHarness result="error" />
</Story>
