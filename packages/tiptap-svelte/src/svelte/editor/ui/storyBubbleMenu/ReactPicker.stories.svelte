<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReactPicker from "./ReactPicker.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Editor/React picker",
    component: ReactPicker,
    args: { onPick: () => undefined, onCancel: () => undefined },
  });
</script>

<Story name="Picker" />

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }} />
