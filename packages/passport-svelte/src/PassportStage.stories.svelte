<script module lang="ts">
  import type { PassportTheme, StoryMode } from "#types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { makePublicPassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
  import { toScene } from "#model/scene.ts";
  import PassportStoryFrame from "#stage/PassportStoryFrame.svelte";
  import PassportStage from "./PassportStage.svelte";

  interface PublicOptions {
    showPeople: boolean;
    initialMode?: StoryMode;
    theme?: PassportTheme;
    phone?: boolean;
  }

  const PEOPLE_HIDDEN = toScene(makePublicPassportFixture(PASSPORT_FIXTURES.typical, false));
  const PEOPLE_SHOWN = toScene(makePublicPassportFixture(PASSPORT_FIXTURES.typical, true));
  const LIGHT = { darkMode: { current: "light" } };
  const noop = () => undefined;

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Public",
    component: PassportStage,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet stage(options: PublicOptions)}
  <PassportStoryFrame phone={options.phone}>
    <PassportStage
      scene={options.showPeople ? PEOPLE_SHOWN : PEOPLE_HIDDEN}
      source="direct"
      variant="public"
      showPeople={options.showPeople}
      initialMode={options.initialMode}
      theme={options.theme ?? "dark"}
      onClose={noop}
    />
  </PassportStoryFrame>
{/snippet}

<Story asChild name="People hidden, story">{@render stage({ showPeople: false })}</Story>

<Story asChild name="People hidden, cover">
  {@render stage({ showPeople: false, initialMode: "cover" })}
</Story>

<Story asChild name="People hidden, map">
  {@render stage({ showPeople: false, initialMode: "map" })}
</Story>

<Story asChild name="People shown, story">{@render stage({ showPeople: true })}</Story>

<Story asChild name="People shown, cover">
  {@render stage({ showPeople: true, initialMode: "cover" })}
</Story>

<Story asChild name="People shown, map">
  {@render stage({ showPeople: true, initialMode: "map" })}
</Story>

<Story asChild name="Light, people hidden, story" parameters={LIGHT}>
  {@render stage({ showPeople: false, theme: "light" })}
</Story>

<Story asChild name="Light, people hidden, map" parameters={LIGHT}>
  {@render stage({ showPeople: false, initialMode: "map", theme: "light" })}
</Story>

<Story asChild name="Light, people shown, story" parameters={LIGHT}>
  {@render stage({ showPeople: true, theme: "light" })}
</Story>

<Story asChild name="Light, people shown, map" parameters={LIGHT}>
  {@render stage({ showPeople: true, initialMode: "map", theme: "light" })}
</Story>

<Story asChild name="Phone 390, people hidden, story">
  {@render stage({ showPeople: false, phone: true })}
</Story>

<Story asChild name="Phone 390, people hidden, map">
  {@render stage({ showPeople: false, initialMode: "map", phone: true })}
</Story>

<Story asChild name="Phone 390, people shown, story">
  {@render stage({ showPeople: true, phone: true })}
</Story>

<Story asChild name="Phone 390, people shown, map, light" parameters={LIGHT}>
  {@render stage({ showPeople: true, initialMode: "map", theme: "light", phone: true })}
</Story>
