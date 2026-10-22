import type { PublicLinkEncoded } from "@reintersect/effect/types/publicLink";
import type { PublicLinkOgCard } from "./publicLinkTypes";
import { describe, expect, it } from "@effect/vitest";
import geistRegular from "@fontsource/geist/files/geist-latin-400-normal.woff?inline";
import geistMedium from "@fontsource/geist/files/geist-latin-500-normal.woff?inline";
import geistSemibold from "@fontsource/geist/files/geist-latin-600-normal.woff?inline";
import { Array, Effect } from "effect";
import { render } from "svelte/server";
import { paletteColor } from "$lib/initials";
import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
import { GEIST_TEXT_MEASURE } from "./ogTextMeasureFixture";
import PublicLinkOgCardView from "./PublicLinkOgCard.svelte";
import { publicLinkOgCard } from "./publicLinkCard";
import { OG_TEXT_WIDTH } from "./publicLinkOgText";
import { renderOgImage } from "./renderOgImage";

const {
  chat,
  decision,
  longChat,
  longPost,
  multiParticipantChat,
  passport,
  post,
  postWithoutReplies,
} = PUBLIC_LINK_STORY_FIXTURES;

const LOGO_URL = "https://apollo.example.com/org_acme/logo.png";

const AVATAR_URL = "https://apollo.example.com/actor_mara/avatar.jpg";

const LOGO = "data:image/png;base64,iVBORw0KGgoAAAAlogo";

const PHOTO = "data:image/jpeg;base64,/9j/";

const ACCENT = "#f2c44a";

const PLAIN = { images: new Map<string, string>(), emojiAccent: null, measure: GEIST_TEXT_MEASURE };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const faceKeys = (card: PublicLinkOgCard) =>
  Array.map(card.people.faces, ({ key, kind }) => [key, kind]);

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

describe("publicLinkOgCard", () => {
  it("puts a post under its circle, with a huge title and the people who replied", () => {
    const card = publicLinkOgCard(post, { ...PLAIN, emojiAccent: ACCENT });

    expect(card).toMatchObject({
      kind: "post",
      header: { tile: { key: "org_acme", logo: null, initial: "A" }, label: "Acme" },
      circle: { name: "Rocicorp", emoji: "🤝", accent: ACCENT },
      title: { text: post.link.title, size: 88, lines: 2 },
      people: { label: "2 replies" },
    });
    expect(faceKeys(card)).toEqual([
      ["actor_aaron", "facehash"],
      ["actor_mara", "facehash"],
    ]);
  });

  it("names the author when the post shares no replies", () => {
    const card = publicLinkOgCard(postWithoutReplies, PLAIN);

    expect(card.people.label).toBe("Aaron Boodman");
    expect(faceKeys(card)).toEqual([["actor_aaron", "facehash"]]);
  });

  it("sets a long title at its smallest size across the full width, and caps the faces at five", () => {
    const card = publicLinkOgCard(longPost, PLAIN);

    expect(card).toMatchObject({
      kind: "post",
      title: { text: longPost.link.title, size: 58, lines: 3, width: OG_TEXT_WIDTH },
    });
    expect(card.people.faces).toHaveLength(5);
  });

  it("steps a title down a size rather than wrapping it onto a third line", () => {
    const title = "Acme - the shared planning tool for the post-launch team.";
    const card = publicLinkOgCard({ ...post, link: { ...post.link, title } }, PLAIN);

    expect(card).toMatchObject({
      kind: "post",
      title: {
        text: "Acme\u00a0- the shared planning tool for the post-launch team.",
        size: 76,
        lines: 2,
      },
    });
  });

  it("drops a blank circle emoji and keeps the circle name neutral without an accent", () => {
    const card = publicLinkOgCard({ ...post, circle: { name: "General", emoji: " " } }, PLAIN);

    expect(card).toMatchObject({ circle: { name: "General", emoji: null, accent: null } });
  });

  it("stamps a decision and quotes its summary beside the people it cites", () => {
    const card = publicLinkOgCard(decision, PLAIN);

    expect(card).toMatchObject({
      kind: "decision",
      header: { label: "Acme · 🤝 Rocicorp" },
      stamp: "Decision",
      title: { text: decision.link.title, size: 76, lines: 2 },
      summary: decision.payload.decision.summary,
      people: { label: "Decided Sep 27" },
    });
    expect(faceKeys(card)).toEqual([
      ["Mara Quinn", "facehash"],
      ["Aaron Boodman", "facehash"],
    ]);
  });

  it("falls back to the decision's owners when it cites nobody", () => {
    const uncited = {
      ...decision,
      payload: {
        ...decision.payload,
        resources: { ...decision.payload.resources, quotes: {} },
      },
    } satisfies PublicLinkEncoded;

    expect(faceKeys(publicLinkOgCard(uncited, PLAIN))).toEqual([
      ["actor_mara", "facehash"],
      ["actor_aaron", "facehash"],
    ]);
  });

  it("shortens a long workspace name so the circle stays in the decision header", () => {
    const card = publicLinkOgCard(
      {
        ...decision,
        workspace: { ...decision.workspace, name: "Northwind Logistics International" },
      },
      PLAIN,
    );

    expect(card.header.label).toBe("Northwind Logisti… · 🤝 Rocicorp");
  });

  it("bubbles a chat's first prompt and ribbons the steps the agent took", () => {
    const card = publicLinkOgCard(chat, PLAIN);

    expect(card).toMatchObject({
      kind: "agentChat",
      header: { label: "Acme" },
      prompt: "Where does the eviction stall stand, and what's left before 0.25.1 ships?",
      agent: {
        seed: "agent_claude_code",
        label: "Claude Code",
        accent: paletteColor("agent_claude_code"),
      },
      steps: "13 steps",
    });
    expect(faceKeys(card)).toEqual([["actor_mara", "facehash"]]);
  });

  it("labels the agent by name without a harness and hides the ribbon without steps", () => {
    const quiet = {
      ...longChat,
      payload: {
        ...longChat.payload,
        agent: { name: "Ops agent", seed: "agent_ops", harness: null },
        turns: Array.filter(longChat.payload.turns, (turn) => turn._tag === "user"),
      },
    } satisfies PublicLinkEncoded;

    expect(publicLinkOgCard(quiet, PLAIN)).toMatchObject({
      agent: { label: "Ops agent" },
      steps: null,
    });
  });

  it("stacks every person who prompted a shared chat", () => {
    expect(faceKeys(publicLinkOgCard(multiParticipantChat, PLAIN))).toEqual([
      ["actor_mara", "facehash"],
      ["actor_dev", "facehash"],
      ["actor_lena", "facehash"],
    ]);
  });

  it("uses the loaded logo and avatars and keeps a facehash for anyone without one", () => {
    const link = {
      ...multiParticipantChat,
      workspace: { ...multiParticipantChat.workspace, logoUrl: LOGO_URL },
      payload: {
        ...multiParticipantChat.payload,
        turns: Array.map(multiParticipantChat.payload.turns, (turn) =>
          turn._tag === "user" && turn.author.id === "actor_mara"
            ? { ...turn, author: { ...turn.author, avatarUrl: AVATAR_URL } }
            : turn,
        ),
      },
    } satisfies PublicLinkEncoded;
    const card = publicLinkOgCard(link, {
      images: new Map([
        [LOGO_URL, LOGO],
        [AVATAR_URL, PHOTO],
      ]),
      emojiAccent: null,
      measure: GEIST_TEXT_MEASURE,
    });

    expect(card.header.tile.logo).toBe(LOGO);
    expect(card.people.faces).toMatchObject([
      { kind: "photo", key: "actor_mara", src: PHOTO },
      { kind: "facehash", key: "actor_dev" },
      { kind: "facehash", key: "actor_lena" },
    ]);
  });

  it("draws a passport's map beside its bearer's current name and counts", () => {
    const renamed = { ...passport, sharer: { ...passport.sharer, name: "Ada Lovelace" } };
    const { circles, people, things } = passport.payload.passport.readout;
    const card = publicLinkOgCard(renamed, PLAIN);

    expect(card).toMatchObject({
      kind: "passport",
      header: { tile: { key: "org_acme" }, label: "Acme" },
      stamp: "Passport",
      title: { text: "Ada Lovelace", size: 96, lines: 3 },
      counts: [
        { key: "circles", value: circles.toLocaleString("en-US"), label: "circles" },
        { key: "people", value: people.toLocaleString("en-US"), label: "people" },
        { key: "things", value: things.toLocaleString("en-US"), label: "things" },
      ],
      map: expect.stringMatching(/^data:image\/svg\+xml;base64,/u),
      people: { label: null },
    });
    expect(faceKeys(card)).toEqual([[passport.sharer.id, "facehash"]]);
  });

  it("centres the bearer's photo on the passport map when it loads", () => {
    const link = { ...passport, sharer: { ...passport.sharer, avatarUrl: AVATAR_URL } };
    const card = publicLinkOgCard(link, {
      images: new Map([[AVATAR_URL, PHOTO]]),
      emojiAccent: null,
      measure: GEIST_TEXT_MEASURE,
    });

    expect(card.people.faces).toMatchObject([{ kind: "photo", src: PHOTO }]);
  });

  it.effect.each([
    { name: "passport", link: passport },
    { name: "post", link: post },
    { name: "long post", link: longPost },
    { name: "decision", link: decision },
    { name: "chat", link: chat },
    { name: "long chat", link: longChat },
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
