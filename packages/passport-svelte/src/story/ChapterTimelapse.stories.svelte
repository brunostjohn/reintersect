<script module lang="ts">
  import type { PassportScene, PassportTheme } from "#types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
  import { toScene } from "#model/scene.ts";
  import { readoutAt } from "#model/series.ts";
  import ChaptersOverlay from "./ChaptersOverlay.svelte";
  import ChaptersOverlayPlayground from "./ChaptersOverlayPlayground.svelte";
  import ChapterTimelapse from "./ChapterTimelapse.svelte";

  interface WeekOptions {
    scene: PassportScene;
    fraction: number;
    theme?: PassportTheme;
    phone?: boolean;
  }

  const TYPICAL = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));
  const THIN = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));
  const LIGHT = { darkMode: { current: "light" } };

  const weekAt = (scene: PassportScene, fraction: number) =>
    scene.weeks[Math.min(scene.weeks.length - 1, Math.floor(scene.weeks.length * fraction))];

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Story/Chapter time-lapse",
    component: ChapterTimelapse,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet week(options: WeekOptions)}
  {@const weekStartMs = weekAt(options.scene, options.fraction)}
  <ChaptersOverlayPlayground theme={options.theme} phone={options.phone}>
    <ChaptersOverlay
      scene={options.scene}
      kind="time_lapse"
      elapsedMs={0}
      readout={readoutAt(options.scene, weekStartMs)}
      {weekStartMs}
      reducedMotion={false}
    />
  </ChaptersOverlayPlayground>
{/snippet}

<Story asChild name="First week">{@render week({ scene: TYPICAL, fraction: 0 })}</Story>

<Story asChild name="Midway">{@render week({ scene: TYPICAL, fraction: 0.5 })}</Story>

<Story asChild name="Last week">{@render week({ scene: TYPICAL, fraction: 1 })}</Story>

<Story asChild name="Thin passport">{@render week({ scene: THIN, fraction: 1 })}</Story>

<Story asChild name="Light" parameters={LIGHT}>
  {@render week({ scene: TYPICAL, fraction: 0.7, theme: "light" })}
</Story>

<Story asChild name="Phone 390">
  {@render week({ scene: TYPICAL, fraction: 0.8, phone: true })}
</Story>

<Story asChild name="Phone 390, light" parameters={LIGHT}>
  {@render week({ scene: TYPICAL, fraction: 0.8, theme: "light", phone: true })}
</Story>
