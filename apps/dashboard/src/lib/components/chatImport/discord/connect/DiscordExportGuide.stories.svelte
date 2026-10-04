<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DiscordExportGuide from "./DiscordExportGuide.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Export guide",
    component: DiscordExportGuide,
  });
</script>

<Story asChild name="Default">
  <div class="w-[560px]">
    <DiscordExportGuide />
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px]">
    <DiscordExportGuide />
  </div>
</Story>
