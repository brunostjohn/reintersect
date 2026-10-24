import { describe, expect, it } from "@effect/vitest";
import geistRegular from "@fontsource/geist/files/geist-latin-400-normal.woff?inline";
import geistMedium from "@fontsource/geist/files/geist-latin-500-normal.woff?inline";
import geistSemibold from "@fontsource/geist/files/geist-latin-600-normal.woff?inline";
import { m } from "@reintersect/copy/messages";
import { Array, Effect } from "effect";
import { render } from "svelte/server";
import { PUBLIC_CHAT_STORY_FIXTURES } from "$lib/publicLinks/publicChatStoryFixture";
import { GEIST_TEXT_MEASURE } from "./ogTextMeasureFixture";
import PublicLinkOgCardView from "./PublicLinkOgCard.svelte";
import { publicLinkOgCard } from "./publicLinkCard";
import { renderOgImage } from "./renderOgImage";

const {
  message,
  messageFromReintersect,
  messageWithoutText,
  conversation,
  conversationDiscussing,
  conversationLineHidden,
  longConversation,
  emptyConversation,
  outcome,
  outcomeDecided,
  outcomeWaiting,
} = PUBLIC_CHAT_STORY_FIXTURES;

const { card } = conversation.payload;

const PLAIN = { images: new Map<string, string>(), emojiAccent: null, measure: GEIST_TEXT_MEASURE };

const HEADER_LABEL = "Acme · 🚀 Product";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const NAMES = new Intl.ListFormat("en-US", { style: "long", type: "conjunction" });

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

describe("public chat message card", () => {
  it("leads with the message's words under its author, in the conversation it sits in", () => {
    const shown = publicLinkOgCard(message, PLAIN);

    expect(shown).toMatchObject({
      kind: "chatMessage",
      header: { tile: { key: "org_acme" }, label: HEADER_LABEL },
      text: {
        text: "Shipping Thursday works. I'll have the pricing copy in by Wednesday.",
        size: 56,
        lines: 3,
      },
      context: m.public_links_viewer_message_in({ title: card.title }),
      people: { label: message.payload.message.author.name },
    });
    expect(Array.map(shown.people.faces, ({ key }) => key)).toEqual([
      message.payload.message.author.id,
    ]);
  });

  it("names the author when the message has no text and no conversation", () => {
    expect(publicLinkOgCard(messageWithoutText, PLAIN)).toMatchObject({
      kind: "chatMessage",
      text: { text: m.public_links_viewer_message_title({ name: "Theo Park" }), size: 68 },
      context: null,
      people: { label: "Theo Park" },
    });
  });
});

describe("public chat conversation card", () => {
  it("shows the title, its status, where it stands and how many messages", () => {
    expect(publicLinkOgCard(conversation, PLAIN)).toMatchObject({
      kind: "chatConversation",
      header: { label: HEADER_LABEL },
      status: { phase: "agreed", label: "Agreed", tone: "#34d399" },
      title: { text: card.title, size: 96, lines: 1 },
      stands: card.whereStands,
      people: { label: "7 messages" },
    });
  });

  it("leaves the count and the standing line off a conversation that has neither", () => {
    expect(publicLinkOgCard(emptyConversation, PLAIN)).toMatchObject({
      kind: "chatConversation",
      status: { phase: "waiting", label: "Waiting on Theo Park and 1 other", tone: "#fbbf24" },
      stands: null,
      people: { label: null },
    });
  });

  it("leaves off a standing line that isn't worth showing", () => {
    expect(publicLinkOgCard(conversationLineHidden, PLAIN)).toMatchObject({
      kind: "chatConversation",
      status: { phase: "waiting" },
      title: { text: conversationLineHidden.payload.card.title },
      stands: null,
    });
  });

  it("leaves the status off a Discussing conversation that has not earned it", () => {
    expect(publicLinkOgCard(conversationDiscussing, PLAIN)).toMatchObject({
      kind: "chatConversation",
      status: null,
      title: { text: conversationDiscussing.payload.card.title },
    });
  });

  it("shows at most five faces", () => {
    expect(publicLinkOgCard(longConversation, PLAIN).people.faces.length).toBeLessThanOrEqual(5);
  });
});

describe("public chat outcome card", () => {
  it("leads with what was agreed and who agreed it", () => {
    expect(publicLinkOgCard(outcome, PLAIN)).toMatchObject({
      kind: "chatOutcome",
      header: { label: HEADER_LABEL },
      status: { phase: "agreed", label: "Agreed" },
      title: { text: card.title, size: 72, lines: 2 },
      line: {
        agreed: true,
        label: m.public_links_viewer_og_agreed(),
        text: card.agreed?.statement,
      },
      people: {
        label: m.public_links_viewer_agreed_by({
          names: NAMES.format(Array.map(card.agreed?.by ?? [], ({ name }) => name)),
        }),
      },
    });
  });

  it("falls back to where it stands, then to no line at all", () => {
    const standing = {
      ...outcome,
      payload: { ...outcome.payload, card: { ...card, agreed: null } },
    };

    expect(publicLinkOgCard(standing, PLAIN)).toMatchObject({
      kind: "chatOutcome",
      line: {
        agreed: false,
        label: m.public_links_viewer_og_stands(),
        text: card.whereStands,
      },
      people: { label: null },
    });
    expect(publicLinkOgCard(outcomeWaiting, PLAIN)).toMatchObject({
      kind: "chatOutcome",
      line: null,
      people: { label: null },
    });
  });
});

describe("public chat cards as images", () => {
  it.effect.each([
    { name: "message", link: message },
    { name: "message from Reintersect", link: messageFromReintersect },
    { name: "message without text", link: messageWithoutText },
    { name: "conversation", link: conversation },
    { name: "conversation with no messages", link: emptyConversation },
    { name: "outcome", link: outcome },
    { name: "outcome with a Decision", link: outcomeDecided },
    { name: "outcome with nothing agreed", link: outcomeWaiting },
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
