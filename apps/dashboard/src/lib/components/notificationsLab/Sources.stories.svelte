<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SourcesSheetPlayground from "./SourcesSheetPlayground.svelte";

  const { Story } = defineMeta({
    title: "Lab/Notifications/Sources",
    component: SourcesSheetPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Every subject, every state" args={{ theme: "dark" }} />

<Story name="Every subject, light" args={{ theme: "light" }} />

<Story name="Every subject, phone" args={{ theme: "dark" }} globals={PHONE} />
