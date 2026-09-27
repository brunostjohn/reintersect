<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import VideoPipPlaceholder from "./VideoPipPlaceholder.svelte";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const { Story } = defineMeta({
    title: "Video/VideoPipPlaceholder",
    component: VideoPipPlaceholder,
    tags: ["autodocs"],
  });
</script>

<Story name="Landscape frame" asChild>
  <div class="relative aspect-video w-full max-w-[720px] overflow-hidden rounded-xl bg-black">
    <VideoPipPlaceholder />
  </div>
</Story>

<Story name="Phone frame" globals={PHONE_VIEWPORT} asChild>
  <div class="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
    <VideoPipPlaceholder />
  </div>
</Story>
