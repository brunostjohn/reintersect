<script module lang="ts">
  import type { PassportTheme, StoryMode } from "#types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChaptersOverlayPlayground from "#story/ChaptersOverlayPlayground.svelte";
  import SegmentProgress from "#story/SegmentProgress.svelte";
  import PassportChrome from "./PassportChrome.svelte";

  interface ChromeOptions {
    mode: StoryMode | "status";
    paused?: boolean;
    theme?: PassportTheme;
    phone?: boolean;
    share?: boolean;
  }

  const LIGHT = { darkMode: { current: "light" } };
  const noop = () => undefined;

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Chrome",
    component: PassportChrome,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet chrome(options: ChromeOptions)}
  <ChaptersOverlayPlayground theme={options.theme} phone={options.phone}>
    <PassportChrome
      mode={options.mode}
      paused={options.paused}
      onClose={noop}
      onSkip={noop}
      onTogglePause={noop}
      onBack={noop}
      onShare={options.share ? noop : undefined}
    >
      {#snippet progress()}
        <SegmentProgress count={4} index={1} progress={0.4} />
      {/snippet}
    </PassportChrome>
  </ChaptersOverlayPlayground>
{/snippet}

<Story asChild name="Story">{@render chrome({ mode: "story" })}</Story>

<Story asChild name="Story paused">{@render chrome({ mode: "story", paused: true })}</Story>

<Story asChild name="Cover">{@render chrome({ mode: "cover" })}</Story>

<Story asChild name="Map">{@render chrome({ mode: "map" })}</Story>

<Story asChild name="Status">{@render chrome({ mode: "status" })}</Story>

<Story asChild name="Cover with share">{@render chrome({ mode: "cover", share: true })}</Story>

<Story asChild name="Map with share">{@render chrome({ mode: "map", share: true })}</Story>

<Story asChild name="Light story" parameters={LIGHT}>
  {@render chrome({ mode: "story", theme: "light" })}
</Story>

<Story asChild name="Light map" parameters={LIGHT}>
  {@render chrome({ mode: "map", theme: "light" })}
</Story>

<Story asChild name="Light map with share" parameters={LIGHT}>
  {@render chrome({ mode: "map", theme: "light", share: true })}
</Story>

<Story asChild name="Phone 390, story">{@render chrome({ mode: "story", phone: true })}</Story>

<Story asChild name="Phone 390, map">{@render chrome({ mode: "map", phone: true })}</Story>

<Story asChild name="Phone 390, cover with share">
  {@render chrome({ mode: "cover", phone: true, share: true })}
</Story>

<Story asChild name="Phone 390, map with share">
  {@render chrome({ mode: "map", phone: true, share: true })}
</Story>
