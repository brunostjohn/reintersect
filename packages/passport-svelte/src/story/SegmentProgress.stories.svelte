<script module lang="ts">
  import type { PassportTheme } from "#types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChaptersOverlayPlayground from "./ChaptersOverlayPlayground.svelte";
  import SegmentProgress from "./SegmentProgress.svelte";

  const LIGHT = { darkMode: { current: "light" } };

  interface BarOptions {
    count: number;
    index: number;
    progress: number;
    theme?: PassportTheme;
    phone?: boolean;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Story/Progress",
    component: SegmentProgress,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet bar(options: BarOptions)}
  <ChaptersOverlayPlayground theme={options.theme} phone={options.phone}>
    <SegmentProgress
      class="absolute inset-x-4 top-3.5"
      count={options.count}
      index={options.index}
      progress={options.progress}
    />
  </ChaptersOverlayPlayground>
{/snippet}

<Story asChild name="First part starting">{@render bar({ count: 4, index: 0, progress: 0 })}</Story>

<Story asChild name="Second part halfway">
  {@render bar({ count: 4, index: 1, progress: 0.5 })}
</Story>

<Story asChild name="Last part full">{@render bar({ count: 4, index: 3, progress: 1 })}</Story>

<Story asChild name="Two parts, thin passport">
  {@render bar({ count: 2, index: 1, progress: 0.3 })}
</Story>

<Story asChild name="Light" parameters={LIGHT}>
  {@render bar({ count: 4, index: 2, progress: 0.65, theme: "light" })}
</Story>

<Story asChild name="Phone 390">
  {@render bar({ count: 4, index: 1, progress: 0.4, phone: true })}
</Story>
