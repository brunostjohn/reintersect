<script module lang="ts">
  import "@fontsource/geist/400.css";
  import "@fontsource/geist/500.css";
  import "@fontsource/geist/600.css";
  import type { PassportFixtureName } from "@reintersect/passport-svelte/fixtures";
  import type { PublicLinkWire } from "$lib/publicLinks/types";
  import { scrubPassport } from "@reintersect/effect/publicLinks";
  import { makePassportFixture, PASSPORT_FIXTURES } from "@reintersect/passport-svelte/fixtures";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect } from "storybook/test";
  import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "$lib/constants";
  import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
  import { GEIST_TEXT_MEASURE } from "./ogTextMeasureFixture";
  import PublicLinkOgCard from "./PublicLinkOgCard.svelte";
  import { publicLinkOgCard } from "./publicLinkCard";

  type PassportLink = Extract<PublicLinkWire, { kind: "passport" }>;

  const { passport } = PUBLIC_LINK_STORY_FIXTURES;

  const PHOTO =
    "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'><rect width='80' height='80' fill='%23b45309'/><circle cx='40' cy='31' r='15' fill='%23fde68a'/><path d='M12 80c3-17 15-25 28-25s25 8 28 25z' fill='%23fde68a'/></svg>";

  const withPhoto = (link: PassportLink) => ({
    ...link,
    sharer: { ...link.sharer, avatarUrl: PHOTO },
  });

  const withMap = (name: PassportFixtureName): PassportLink => ({
    ...passport,
    payload: {
      passport: scrubPassport(makePassportFixture(PASSPORT_FIXTURES[name]), {
        showPeople: false,
        salt: "og_story",
      }),
      showPeople: false,
    },
  });

  const cardOf = (link: PassportLink) =>
    publicLinkOgCard(withPhoto(link), {
      images: new Map([[PHOTO, PHOTO]]),
      emojiAccent: null,
      measure: GEIST_TEXT_MEASURE,
    });

  const { Story } = defineMeta({
    title: "Share/Public link OG card",
    component: PublicLinkOgCard,
    parameters: { layout: "centered" },
  });
</script>

{#snippet frame(link: PassportLink)}
  <div
    class="overflow-hidden"
    style:width="{OG_IMAGE_WIDTH}px"
    style:height="{OG_IMAGE_HEIGHT}px"
    data-og-card=""
  >
    <PublicLinkOgCard card={cardOf(link)} />
  </div>
{/snippet}

<Story
  name="Passport"
  asChild
  play={async ({ canvasElement }) => {
    const map = canvasElement.querySelector<HTMLImageElement>("[data-og-card] img[width='500']");
    await expect(map?.src).toMatch(/^data:image\/svg\+xml;base64,/u);
  }}
>
  {@render frame(passport)}
</Story>

<Story name="Passport, long name" asChild>
  {@render frame({ ...passport, sharer: { ...passport.sharer, name: "Aiyana Fairweather-Okonkwo" } })}
</Story>

<Story name="Passport, thin map" asChild>{@render frame(withMap("thin"))}</Story>

<Story name="Passport, large map" asChild>{@render frame(withMap("large"))}</Story>
