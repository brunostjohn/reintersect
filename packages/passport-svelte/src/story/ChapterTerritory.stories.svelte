<script module lang="ts">
  import type { PassportScene, PassportTheme } from "#types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    makePassportFixture,
    makePublicPassportFixture,
    PASSPORT_FIXTURES,
  } from "#fixtures/passportFixtures.ts";
  import { toScene } from "#model/scene.ts";
  import ChaptersOverlay from "./ChaptersOverlay.svelte";
  import ChaptersOverlayPlayground from "./ChaptersOverlayPlayground.svelte";
  import ChapterTerritory from "./ChapterTerritory.svelte";
  import { COUNT_FROM_MS, COUNT_MS, TERRITORY_BAR_AT_MS } from "./timing";

  interface TerritoryOptions {
    scene?: PassportScene;
    theme?: PassportTheme;
    phone?: boolean;
    elapsedMs?: number;
    reducedMotion?: boolean;
  }

  const TYPICAL = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));
  const LONG_NAMES = toScene(makePassportFixture(PASSPORT_FIXTURES.longNames));
  const UNNAMED = toScene(makePublicPassportFixture(PASSPORT_FIXTURES.typical, false));
  const SETTLED_MS = 4000;
  const COUNTING_MS = COUNT_FROM_MS + COUNT_MS / 5;
  const FILLING_MS = TERRITORY_BAR_AT_MS + 250;
  const LIGHT = { darkMode: { current: "light" } };

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Story/Chapter territory",
    component: ChapterTerritory,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet territory(options: TerritoryOptions)}
  {@const scene = options.scene ?? TYPICAL}
  <ChaptersOverlayPlayground theme={options.theme} phone={options.phone}>
    <ChaptersOverlay
      {scene}
      kind="territory"
      elapsedMs={options.elapsedMs ?? SETTLED_MS}
      readout={scene.readout}
      weekStartMs={scene.endMs}
      reducedMotion={options.reducedMotion ?? false}
    />
  </ChaptersOverlayPlayground>
{/snippet}

<Story asChild name="Settled">{@render territory({})}</Story>

<Story asChild name="Counting">{@render territory({ elapsedMs: COUNTING_MS })}</Story>

<Story asChild name="Bars filling">{@render territory({ elapsedMs: FILLING_MS })}</Story>

<Story asChild name="Long names">{@render territory({ scene: LONG_NAMES })}</Story>

<Story asChild name="Unnamed">{@render territory({ scene: UNNAMED })}</Story>

<Story asChild name="Light, unnamed" parameters={LIGHT}>
  {@render territory({ scene: UNNAMED, theme: "light" })}
</Story>

<Story asChild name="Reduced motion at the start">
  {@render territory({ elapsedMs: 0, reducedMotion: true })}
</Story>

<Story asChild name="Light" parameters={LIGHT}>{@render territory({ theme: "light" })}</Story>

<Story asChild name="Phone 390">{@render territory({ phone: true })}</Story>

<Story asChild name="Phone 390, light" parameters={LIGHT}>
  {@render territory({ theme: "light", phone: true })}
</Story>

<Story asChild name="Phone 390, unnamed">
  {@render territory({ scene: UNNAMED, phone: true })}
</Story>
