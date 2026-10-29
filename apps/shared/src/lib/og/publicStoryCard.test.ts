import { describe, expect, it } from "@effect/vitest";
import geistRegular from "@fontsource/geist/files/geist-latin-400-normal.woff?inline";
import geistMedium from "@fontsource/geist/files/geist-latin-500-normal.woff?inline";
import geistSemibold from "@fontsource/geist/files/geist-latin-600-normal.woff?inline";
import { m } from "@reintersect/copy/messages";
import { Effect } from "effect";
import { render } from "svelte/server";
import { PUBLIC_STORY_STORY_FIXTURES } from "$lib/publicLinks/publicStoryStoryFixture";
import { GEIST_TEXT_MEASURE } from "./ogTextMeasureFixture";
import PublicLinkOgCardView from "./PublicLinkOgCard.svelte";
import { publicLinkOgCard } from "./publicLinkCard";
import { publicLinkOgPeople } from "./publicLinkOgPeople";
import { OG_TEXT_WIDTH } from "./publicLinkOgText";
import { STORY_OG_EMOJI_BOX, STORY_OG_EMOJI_GAP } from "./publicStoryCard";
import { renderOgImage } from "./renderOgImage";

const { story, noStands, untitled, long } = PUBLIC_STORY_STORY_FIXTURES;

const PLAIN = { images: new Map<string, string>(), emojiAccent: null, measure: GEIST_TEXT_MEASURE };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const loadFonts = Effect.forEach(
  [
    { url: geistRegular, weight: 400 },
    { url: geistMedium, weight: 500 },
    { url: geistSemibold, weight: 600 },
  ] as const,
  ({ url, weight }) =>
    Effect.promise(() => fetch(url).then((response) => response.arrayBuffer())).pipe(
      Effect.map((data) => ({ name: "Geist", data, weight, style: "normal" as const })),
    ),
);

const pngSize = (png: Uint8Array) => {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);

  return { width: view.getUint32(16), height: view.getUint32(20) };
};

describe("public story card", () => {
  it("leads with the story emoji, the title and where it stands, under a Story stamp", () => {
    expect(publicLinkOgCard(story, PLAIN)).toMatchObject({
      kind: "story",
      header: { label: "Acme · 📱 Mobile" },
      stamp: m.public_links_viewer_og_story(),
      emoji: "🚀",
      title: { text: "Mobile app launch" },
      stands: story.payload.masthead.whereStands,
      status: { phase: "doing", label: m.circle_chat_status_phase({ phase: "doing" }) },
      people: { label: null },
    });
  });

  it("leaves room for the emoji beside the title", () => {
    const shown = publicLinkOgCard(story, PLAIN);
    const plain = publicLinkOgCard(
      {
        ...story,
        payload: { ...story.payload, masthead: { ...story.payload.masthead, emoji: null } },
      },
      PLAIN,
    );

    expect(shown.kind === "story" && shown.title.width).toBeLessThanOrEqual(
      OG_TEXT_WIDTH - STORY_OG_EMOJI_BOX - STORY_OG_EMOJI_GAP,
    );
    expect(plain).toMatchObject({ kind: "story", emoji: null });
  });

  it("names an untitled story and leaves the standing line off when there is none", () => {
    expect(publicLinkOgCard(untitled, PLAIN)).toMatchObject({
      kind: "story",
      emoji: null,
      title: { text: m.stories_untitled() },
      stands: null,
      status: { phase: "discussing" },
    });
    expect(publicLinkOgCard(noStands, PLAIN)).toMatchObject({ kind: "story", stands: null });
  });

  it("clamps a long title to two lines above a long standing line", () => {
    expect(publicLinkOgCard(long, PLAIN)).toMatchObject({
      kind: "story",
      title: { lines: 2 },
      stands: long.payload.masthead.whereStands,
    });
  });

  it("shows up to five of the story's people, then the sharer when there are none", () => {
    expect(publicLinkOgPeople(story)).toHaveLength(5);
    expect(publicLinkOgPeople(untitled)).toEqual([untitled.sharer]);
  });

  it.effect.each([
    { name: "populated", link: story },
    { name: "no standing line", link: noStands },
    { name: "untitled", link: untitled },
    { name: "long", link: long },
  ])("renders the $name card to a 1200 by 630 PNG", ({ link }) =>
    Effect.gen(function* () {
      const fonts = yield* loadFonts;

      const html = render(PublicLinkOgCardView, {
        props: { card: publicLinkOgCard(link, PLAIN) },
      }).body;
      const png = yield* renderOgImage({
        html,
        width: 1200,
        height: 630,
        fonts,
        loadAdditionalAsset: () => Promise.resolve([]),
      });

      expect([...png.slice(0, 8)]).toEqual(PNG_SIGNATURE);
      expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
    }),
  );
});
