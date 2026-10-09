<script module lang="ts">
  import type { PassportScene, PassportTheme } from "#types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    makePassportFixture,
    makePublicPassportFixture,
    PASSPORT_FIXTURES,
  } from "#fixtures/passportFixtures.ts";
  import { toScene } from "#model/scene.ts";
  import ChapterPeople from "./ChapterPeople.svelte";
  import ChaptersOverlay from "./ChaptersOverlay.svelte";
  import ChaptersOverlayPlayground from "./ChaptersOverlayPlayground.svelte";
  import { PERSON_LAND_MS, personAppearMs } from "./timing";

  interface PeopleOptions {
    scene?: PassportScene;
    theme?: PassportTheme;
    phone?: boolean;
    elapsedMs?: number;
    reducedMotion?: boolean;
  }

  const TYPICAL = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));
  const NO_PHOTO = toScene(makePassportFixture(PASSPORT_FIXTURES.noPhoto));
  const LONG_NAMES = toScene(makePassportFixture(PASSPORT_FIXTURES.longNames));
  const ANONYMOUS = toScene(makePublicPassportFixture(PASSPORT_FIXTURES.typical, false));
  const SETTLED_MS = 4000;
  const ARRIVING_MS = personAppearMs(2) + PERSON_LAND_MS + 120;
  const LIGHT = { darkMode: { current: "light" } };

  const keepPeople = (scene: PassportScene, count: number) =>
    scene.chapters.people === null
      ? scene
      : {
          ...scene,
          chapters: {
            ...scene.chapters,
            people: {
              ...scene.chapters.people,
              people: scene.chapters.people.people.slice(0, count),
            },
          },
        };

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Story/Chapter people",
    component: ChapterPeople,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet people(options: PeopleOptions)}
  {@const scene = options.scene ?? TYPICAL}
  <ChaptersOverlayPlayground theme={options.theme} phone={options.phone}>
    <ChaptersOverlay
      {scene}
      kind="people"
      elapsedMs={options.elapsedMs ?? SETTLED_MS}
      readout={scene.readout}
      weekStartMs={scene.endMs}
      reducedMotion={options.reducedMotion ?? false}
    />
  </ChaptersOverlayPlayground>
{/snippet}

<Story asChild name="Five people">{@render people({})}</Story>

<Story asChild name="People arriving">{@render people({ elapsedMs: ARRIVING_MS })}</Story>

<Story asChild name="One person">{@render people({ scene: keepPeople(TYPICAL, 1) })}</Story>

<Story asChild name="Long names">{@render people({ scene: LONG_NAMES })}</Story>

<Story asChild name="No photos">{@render people({ scene: NO_PHOTO })}</Story>

<Story asChild name="Anonymous">{@render people({ scene: ANONYMOUS })}</Story>

<Story asChild name="Light, anonymous" parameters={LIGHT}>
  {@render people({ scene: ANONYMOUS, theme: "light" })}
</Story>

<Story asChild name="Reduced motion at the start">
  {@render people({ elapsedMs: 0, reducedMotion: true })}
</Story>

<Story asChild name="Light" parameters={LIGHT}>{@render people({ theme: "light" })}</Story>

<Story asChild name="Light, no photos" parameters={LIGHT}>
  {@render people({ scene: NO_PHOTO, theme: "light" })}
</Story>

<Story asChild name="Phone 390">{@render people({ phone: true })}</Story>

<Story asChild name="Phone 390, light" parameters={LIGHT}>
  {@render people({ theme: "light", phone: true })}
</Story>

<Story asChild name="Phone 390, long names">
  {@render people({ scene: LONG_NAMES, phone: true })}
</Story>

<Story asChild name="Phone 390, anonymous">
  {@render people({ scene: ANONYMOUS, phone: true })}
</Story>
