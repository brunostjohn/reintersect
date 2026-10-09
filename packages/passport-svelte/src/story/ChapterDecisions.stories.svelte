<script module lang="ts">
  import type { PassportScene, PassportTheme } from "#types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
  import { toScene } from "#model/scene.ts";
  import ChapterDecisions from "./ChapterDecisions.svelte";
  import ChaptersOverlay from "./ChaptersOverlay.svelte";
  import ChaptersOverlayPlayground from "./ChaptersOverlayPlayground.svelte";
  import { COUNT_FROM_MS, COUNT_MS } from "./timing";

  interface DecisionsOptions {
    scene?: PassportScene;
    theme?: PassportTheme;
    phone?: boolean;
    elapsedMs?: number;
    reducedMotion?: boolean;
  }

  const TYPICAL = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));
  const THIN = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));
  const SETTLED_MS = 4000;
  const COUNTING_MS = COUNT_FROM_MS + COUNT_MS / 5;
  const LIGHT = { darkMode: { current: "light" } };

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Story/Chapter decisions",
    component: ChapterDecisions,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet decisions(options: DecisionsOptions)}
  {@const scene = options.scene ?? TYPICAL}
  <ChaptersOverlayPlayground theme={options.theme} phone={options.phone}>
    <ChaptersOverlay
      {scene}
      kind="decisions"
      elapsedMs={options.elapsedMs ?? SETTLED_MS}
      readout={scene.readout}
      weekStartMs={scene.endMs}
      reducedMotion={options.reducedMotion ?? false}
    />
  </ChaptersOverlayPlayground>
{/snippet}

<Story asChild name="Settled">{@render decisions({})}</Story>

<Story asChild name="Counting">{@render decisions({ elapsedMs: COUNTING_MS })}</Story>

<Story asChild name="Thin passport">{@render decisions({ scene: THIN })}</Story>

<Story asChild name="Reduced motion at the start">
  {@render decisions({ elapsedMs: 0, reducedMotion: true })}
</Story>

<Story asChild name="Light" parameters={LIGHT}>{@render decisions({ theme: "light" })}</Story>

<Story asChild name="Phone 390">{@render decisions({ phone: true })}</Story>

<Story asChild name="Phone 390, light" parameters={LIGHT}>
  {@render decisions({ theme: "light", phone: true })}
</Story>
