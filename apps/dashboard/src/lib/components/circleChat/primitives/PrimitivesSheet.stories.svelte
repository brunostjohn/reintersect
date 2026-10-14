<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PrimitivesSheetPlayground from "./PrimitivesSheetPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Primitives/Sheet",
    component: PrimitivesSheetPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Dark" args={{ theme: "dark" }} />

<Story name="Light" args={{ theme: "light" }} />

<Story name="Focused, dark" args={{ theme: "dark", initialFocus: "typing" }} />

<Story name="Focused, light" args={{ theme: "light", initialFocus: "pricing" }} />

<Story name="Narrow container, dark" args={{ theme: "dark", width: "narrow" }} />

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Follows the toolbar" />
