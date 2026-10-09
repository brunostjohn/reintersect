<script module lang="ts">
  import type { PassportScene, PassportTheme } from "#types.ts";
  import type { StorySegmentKind } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
  import { toScene } from "#model/scene.ts";
  import ChaptersOverlay from "./ChaptersOverlay.svelte";
  import ChaptersOverlayPlayground from "./ChaptersOverlayPlayground.svelte";

  interface PanelOptions {
    kind: StorySegmentKind;
    scene?: PassportScene;
    theme?: PassportTheme;
    phone?: boolean;
    elapsedMs?: number;
    reducedMotion?: boolean;
  }

  const TYPICAL = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));
  const THIN = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));
  const SETTLED_MS = 4000;
  const LIGHT = { darkMode: { current: "light" } };

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Story/Overlay",
    component: ChaptersOverlay,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet panel(options: PanelOptions)}
  {@const scene = options.scene ?? TYPICAL}
  <ChaptersOverlayPlayground theme={options.theme} phone={options.phone}>
    <ChaptersOverlay
      {scene}
      kind={options.kind}
      elapsedMs={options.elapsedMs ?? SETTLED_MS}
      readout={scene.readout}
      weekStartMs={scene.weeks[scene.weeks.length - 1]}
      reducedMotion={options.reducedMotion ?? false}
    />
  </ChaptersOverlayPlayground>
{/snippet}

<Story asChild name="Time-lapse">{@render panel({ kind: "time_lapse" })}</Story>

<Story asChild name="Your people">{@render panel({ kind: "people" })}</Story>

<Story asChild name="Your territory">{@render panel({ kind: "territory" })}</Story>

<Story asChild name="Decisions">{@render panel({ kind: "decisions" })}</Story>

<Story asChild name="Thin passport, decisions">
  {@render panel({ kind: "decisions", scene: THIN })}
</Story>

<Story asChild name="Reduced motion, your people">
  {@render panel({ kind: "people", elapsedMs: 0, reducedMotion: true })}
</Story>

<Story asChild name="Light, time-lapse" parameters={LIGHT}>
  {@render panel({ kind: "time_lapse", theme: "light" })}
</Story>

<Story asChild name="Light, your people" parameters={LIGHT}>
  {@render panel({ kind: "people", theme: "light" })}
</Story>

<Story asChild name="Light, your territory" parameters={LIGHT}>
  {@render panel({ kind: "territory", theme: "light" })}
</Story>

<Story asChild name="Light, decisions" parameters={LIGHT}>
  {@render panel({ kind: "decisions", theme: "light" })}
</Story>

<Story asChild name="Phone 390, time-lapse">
  {@render panel({ kind: "time_lapse", phone: true })}
</Story>

<Story asChild name="Phone 390, your people">
  {@render panel({ kind: "people", phone: true })}
</Story>

<Story asChild name="Phone 390, your territory">
  {@render panel({ kind: "territory", phone: true })}
</Story>

<Story asChild name="Phone 390, decisions">
  {@render panel({ kind: "decisions", phone: true })}
</Story>

<Story asChild name="Phone 390, light, your people" parameters={LIGHT}>
  {@render panel({ kind: "people", theme: "light", phone: true })}
</Story>
