<script module lang="ts">
  import type { PassportScene, PassportTheme } from "#types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
  import { toScene } from "#model/scene.ts";
  import ChaptersOverlayPlayground from "#story/ChaptersOverlayPlayground.svelte";
  import PassportCover from "./PassportCover.svelte";

  interface CoverOptions {
    scene?: PassportScene;
    theme?: PassportTheme;
    reducedMotion?: boolean;
    phone?: boolean;
  }

  const TYPICAL = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));
  const THIN = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));
  const LONG_NAMES = toScene(makePassportFixture(PASSPORT_FIXTURES.longNames));
  const LIGHT = { darkMode: { current: "light" } };
  const noop = () => undefined;

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Cover",
    component: PassportCover,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet cover(options: CoverOptions)}
  <ChaptersOverlayPlayground theme={options.theme} phone={options.phone}>
    <PassportCover
      scene={options.scene ?? TYPICAL}
      shown
      reducedMotion={options.reducedMotion ?? false}
      onExplore={noop}
    />
  </ChaptersOverlayPlayground>
{/snippet}

<Story asChild name="Typical">{@render cover({})}</Story>

<Story asChild name="Thin passport">{@render cover({ scene: THIN })}</Story>

<Story asChild name="Long name">{@render cover({ scene: LONG_NAMES })}</Story>

<Story asChild name="Reduced motion">{@render cover({ reducedMotion: true })}</Story>

<Story asChild name="Light" parameters={LIGHT}>{@render cover({ theme: "light" })}</Story>

<Story asChild name="Phone 390">{@render cover({ phone: true })}</Story>

<Story asChild name="Phone 390, light" parameters={LIGHT}>
  {@render cover({ theme: "light", phone: true })}
</Story>

<Story asChild name="Phone 390, long name">
  {@render cover({ scene: LONG_NAMES, phone: true })}
</Story>
