<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import Skeleton from "./skeleton.svelte";

  const { Story } = defineMeta({
    title: "UI/Skeleton",
    component: Skeleton,
    args: { class: "h-4 w-24" },
  });
</script>

<Story name="Block" />

<Story name="Inline">
  <p class="text-sm">
    <Skeleton tag="span" class="inline-block h-[1em] w-24 align-middle" />
  </p>
</Story>
