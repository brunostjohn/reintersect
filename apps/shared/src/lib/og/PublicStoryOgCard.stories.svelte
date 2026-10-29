<script module lang="ts">
  import "@fontsource/geist/400.css";
  import "@fontsource/geist/500.css";
  import "@fontsource/geist/600.css";
  import type { PublicLinkWire } from "$lib/publicLinks/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { expect } from "storybook/test";
  import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "$lib/constants";
  import { PUBLIC_STORY_STORY_FIXTURES } from "$lib/publicLinks/publicStoryStoryFixture";
  import { GEIST_TEXT_MEASURE } from "./ogTextMeasureFixture";
  import PublicLinkOgCard from "./PublicLinkOgCard.svelte";
  import { publicLinkOgCard } from "./publicLinkCard";

  const { story, noStands, untitled, long } = PUBLIC_STORY_STORY_FIXTURES;

  const PHOTO =
    "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'><rect width='80' height='80' fill='%230e7490'/><circle cx='40' cy='31' r='15' fill='%23a5f3fc'/><path d='M12 80c3-17 15-25 28-25s25 8 28 25z' fill='%23a5f3fc'/></svg>";

  const NO_EMOJI: PublicLinkWire = {
    ...story,
    payload: { ...story.payload, masthead: { ...story.payload.masthead, emoji: null } },
  };

  const WITH_PHOTO: PublicLinkWire = {
    ...story,
    payload: {
      ...story.payload,
      masthead: {
        ...story.payload.masthead,
        people: Array.map(story.payload.masthead.people, (person, index) =>
          index === 0 ? { ...person, avatarUrl: PHOTO } : person,
        ),
      },
    },
  };

  const cardOf = (link: PublicLinkWire) =>
    publicLinkOgCard(link, {
      images: new Map([[PHOTO, PHOTO]]),
      emojiAccent: null,
      measure: GEIST_TEXT_MEASURE,
    });

  const { Story } = defineMeta({
    title: "Share/Public link OG card, story",
    component: PublicLinkOgCard,
    parameters: { layout: "centered" },
  });
</script>

{#snippet frame(link: PublicLinkWire)}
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
  name="Story"
  asChild
  play={async ({ canvasElement }) => {
    const emoji = canvasElement.querySelector("[data-og-story-emoji]");
    await expect(emoji?.textContent?.trim()).toBe("🚀");
  }}
>
  {@render frame(WITH_PHOTO)}
</Story>

<Story name="No where it stands" asChild>{@render frame(noStands)}</Story>

<Story name="No emoji" asChild>{@render frame(NO_EMOJI)}</Story>

<Story name="Untitled, no people" asChild>{@render frame(untitled)}</Story>

<Story
  name="Long title and where it stands"
  asChild
  play={async ({ canvasElement }) => {
    const card = canvasElement.querySelector("[data-og-card]")?.getBoundingClientRect();
    const emoji = canvasElement.querySelector("[data-og-story-emoji]")?.getBoundingClientRect();
    await expect(emoji?.bottom ?? Number.NaN).toBeLessThan(card?.bottom ?? Number.NaN);
  }}
>
  {@render frame(long)}
</Story>
