<script module lang="ts">
  import type { PassportBand, PassportScene, PassportTheme } from "#types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
  import { BANDS, NODE_TYPES } from "#model/constants.ts";
  import { toScene } from "#model/scene.ts";
  import { PASSPORT_THEMES } from "#render/theme.ts";
  import { focusCardModel } from "./focusCard";
  import MapFocusCard from "./MapFocusCard.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Map focus card",
    component: MapFocusCard,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
  const TYPICAL = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));
  const LONG_NAMES = toScene(makePassportFixture(PASSPORT_FIXTURES.longNames));

  const connectionsOf = (scene: PassportScene, index: number) =>
    focusCardModel(scene, index).connections;

  const incomingOf = (scene: PassportScene, index: number) =>
    scene.edges.target.filter(
      (target, edge) => target === index && scene.edges.source[edge] !== scene.selfIndex,
    ).length;

  const inBand = (scene: PassportScene, band: PassportBand) =>
    [...scene.names.keys()].filter((index) => BANDS[scene.band[index]] === band);

  const isPerson = (scene: PassportScene, index: number) =>
    NODE_TYPES[scene.type[index]] === "person";

  const best = (indices: readonly number[], score: (index: number) => number) =>
    indices.reduce((top, index) => (score(index) > score(top) ? index : top));

  const YOUR_PERSON = best(
    inBand(TYPICAL, "mine").filter((index) => isPerson(TYPICAL, index)),
    (index) => connectionsOf(TYPICAL, index),
  );
  const CIRCLES_THING = best(
    inBand(TYPICAL, "circles").filter((index) => !isPerson(TYPICAL, index)),
    (index) => incomingOf(TYPICAL, index),
  );
  const BUSIEST = best([...inBand(TYPICAL, "mine"), ...inBand(TYPICAL, "circles")], (index) =>
    connectionsOf(TYPICAL, index),
  );
  const FURTHER_OUT = best(
    inBand(TYPICAL, "unexplored"),
    (index) => -connectionsOf(TYPICAL, index),
  );
  const LONGEST_NAME = best(
    [...inBand(LONG_NAMES, "mine"), ...inBand(LONG_NAMES, "circles")].filter(
      (index) => connectionsOf(LONG_NAMES, index) > 0,
    ),
    (index) => LONG_NAMES.names[index].length,
  );

  const noop = () => undefined;
</script>

{#snippet stage(scene: PassportScene, index: number, theme: PassportTheme = "dark")}
  <div
    class="relative h-dvh overflow-hidden font-sans"
    style:background-color={PASSPORT_THEMES[theme].ground}
  >
    <MapFocusCard {scene} {index} onClear={noop} onSelect={noop} />
  </div>
{/snippet}

<Story asChild name="Your person">{@render stage(TYPICAL, YOUR_PERSON)}</Story>

<Story asChild name="Your person, light" parameters={LIGHT}>
  {@render stage(TYPICAL, YOUR_PERSON, "light")}
</Story>

<Story asChild name="Circles thing with incoming links">
  {@render stage(TYPICAL, CIRCLES_THING)}
</Story>

<Story asChild name="Circles thing, light" parameters={LIGHT}>
  {@render stage(TYPICAL, CIRCLES_THING, "light")}
</Story>

<Story asChild name="Further out, no links">{@render stage(TYPICAL, FURTHER_OUT)}</Story>

<Story asChild name="More than seven links">{@render stage(TYPICAL, BUSIEST)}</Story>

<Story asChild name="More than seven links, light" parameters={LIGHT}>
  {@render stage(TYPICAL, BUSIEST, "light")}
</Story>

<Story asChild name="Long name">{@render stage(LONG_NAMES, LONGEST_NAME)}</Story>

<Story asChild name="Phone" globals={PHONE}>{@render stage(TYPICAL, BUSIEST)}</Story>

<Story asChild name="Phone, light" globals={PHONE} parameters={LIGHT}>
  {@render stage(TYPICAL, BUSIEST, "light")}
</Story>

<Story asChild name="Phone, long name" globals={PHONE}>
  {@render stage(LONG_NAMES, LONGEST_NAME)}
</Story>
