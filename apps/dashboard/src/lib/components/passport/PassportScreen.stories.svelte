<script module lang="ts">
  import type { PassportScene } from "@reintersect/passport-svelte";
  import type { ComponentProps } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { toScene } from "@reintersect/passport-svelte";
  import { makePassportFixture, PASSPORT_FIXTURES } from "@reintersect/passport-svelte/fixtures";
  import { PassportStagePlayground } from "@reintersect/passport-svelte/stories";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import PassportScreen from "./PassportScreen.svelte";
  import PassportScreenPlayground from "./PassportScreenPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Screen",
    component: PassportScreen,
    parameters: { layout: "fullscreen" },
  });

  type ScreenOptions = ComponentProps<typeof PassportScreenPlayground>;

  const ready = (scene: PassportScene) => ({ status: "ready" as const, scene });
  const LIGHT = { darkMode: { current: "light" } };

  const openShare = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: m.passport_share() }),
    );
    await expect(
      await within(document.body).findByRole("heading", {
        name: m.public_links_dialog_title_passport(),
      }),
    ).toBeVisible();
  };

  const noShare = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("button", { name: m.passport_close() })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: m.passport_share() })).toBeNull();
  };

  const TYPICAL = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));
  const THIN = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));
  const NO_PHOTO = toScene(makePassportFixture(PASSPORT_FIXTURES.noPhoto));
</script>

{#snippet screen(options: ScreenOptions)}
  <PassportScreenPlayground {...options} />
{/snippet}

<Story asChild name="Loading">{@render screen({ state: { status: "loading" } })}</Story>

<Story asChild name="Error">{@render screen({ state: { status: "error" } })}</Story>

<Story asChild name="Not ready yet">{@render screen({ state: { status: "unavailable" } })}</Story>

<Story asChild name="Thin passport, story">{@render screen({ state: ready(THIN) })}</Story>

<Story asChild name="Thin passport, cover">
  {@render screen({ state: ready(THIN), initialMode: "cover" })}
</Story>

<Story asChild name="Thin passport, map">
  {@render screen({ state: ready(THIN), initialMode: "map" })}
</Story>

<Story asChild name="Typical story">{@render screen({ state: ready(TYPICAL) })}</Story>

<Story asChild name="Typical cover">
  {@render screen({ state: ready(TYPICAL), initialMode: "cover" })}
</Story>

<Story asChild name="Typical map">
  {@render screen({ state: ready(TYPICAL), initialMode: "map" })}
</Story>

<Story asChild name="Share from the cover" play={openShare}>
  {@render screen({ state: ready(TYPICAL), initialMode: "cover" })}
</Story>

<Story asChild name="Share from the map, people shown" play={openShare}>
  {@render screen({
    state: ready(TYPICAL),
    initialMode: "map",
    shared: { includePeople: true },
  })}
</Story>

<Story asChild name="Public links off, no Share" play={noShare}>
  {@render screen({ state: ready(TYPICAL), initialMode: "cover", publicLinks: "off" })}
</Story>

<Story asChild name="Phone 390, share" play={openShare}>
  {@render screen({ state: ready(TYPICAL), initialMode: "cover", phone: true })}
</Story>

<Story asChild name="Large map, frame time">
  <PassportStagePlayground scene={toScene(makePassportFixture(PASSPORT_FIXTURES.large))} />
</Story>

<Story asChild name="Huge map, frame time">
  <PassportStagePlayground scene={toScene(makePassportFixture(PASSPORT_FIXTURES.huge))} />
</Story>

<Story asChild name="Huge story">
  {@render screen({ state: ready(toScene(makePassportFixture(PASSPORT_FIXTURES.huge))) })}
</Story>

<Story asChild name="Light story" parameters={LIGHT}>
  {@render screen({ state: ready(TYPICAL), theme: "light" })}
</Story>

<Story asChild name="Light cover" parameters={LIGHT}>
  {@render screen({ state: ready(TYPICAL), theme: "light", initialMode: "cover" })}
</Story>

<Story asChild name="Light map" parameters={LIGHT}>
  {@render screen({ state: ready(TYPICAL), theme: "light", initialMode: "map" })}
</Story>

<Story asChild name="No photos story">{@render screen({ state: ready(NO_PHOTO) })}</Story>

<Story asChild name="No photos map">
  {@render screen({ state: ready(NO_PHOTO), initialMode: "map" })}
</Story>

<Story asChild name="Reduced motion story">
  {@render screen({ state: ready(TYPICAL), reducedMotion: true })}
</Story>

<Story asChild name="Reduced motion map">
  {@render screen({ state: ready(TYPICAL), initialMode: "map", reducedMotion: true })}
</Story>

<Story asChild name="Phone 390, story">
  {@render screen({ state: ready(TYPICAL), phone: true })}
</Story>

<Story asChild name="Phone 390, cover">
  {@render screen({ state: ready(TYPICAL), initialMode: "cover", phone: true })}
</Story>

<Story asChild name="Phone 390, map">
  {@render screen({ state: ready(TYPICAL), initialMode: "map", phone: true })}
</Story>

<Story asChild name="Phone 390, light story" parameters={LIGHT}>
  {@render screen({ state: ready(TYPICAL), theme: "light", phone: true })}
</Story>

<Story asChild name="Phone 390, light cover" parameters={LIGHT}>
  {@render screen({ state: ready(TYPICAL), theme: "light", initialMode: "cover", phone: true })}
</Story>

<Story asChild name="Phone 390, loading">
  {@render screen({ state: { status: "loading" }, phone: true })}
</Story>
