import { describe, expect, it } from "@effect/vitest";
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH, SHARED_ROBOTS } from "$lib/constants";
import { livePassportLink } from "./livePassport";
import { PUBLIC_LINK_THEME_COLOR, publicLinkMetaTags, publicLinkStateMeta } from "./meta";
import { PUBLIC_LINK_STORY_FIXTURES } from "./publicLinkStoryFixture";

const { chat, decision, passport, post } = PUBLIC_LINK_STORY_FIXTURES;

const SHARE_ORIGIN = "https://shared.reintersect.test/";

const TOKEN = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

const PAGE_URL = `https://shared.reintersect.test/post/${TOKEN}`;

const OEMBED_URL = `https://shared.reintersect.test/oembed?url=${encodeURIComponent(PAGE_URL)}&format=json`;

const PAGE = {
  shareOrigin: SHARE_ORIGIN,
  pagePath: `/post/${TOKEN}`,
  embedPath: `/embed/post/${TOKEN}`,
  oembedUrl: OEMBED_URL,
};

describe("publicLinkMetaTags", () => {
  it("describes the snapshot as an article with its own card, never indexed", () => {
    const meta = publicLinkMetaTags({ link: post, ...PAGE });

    expect(meta).toMatchObject({
      title: `${post.link.title} | Reintersect`,
      canonical: PAGE_URL,
      robots: SHARED_ROBOTS,
      openGraph: {
        url: PAGE_URL,
        type: "article",
        title: post.link.title,
        description: expect.stringContaining("Since Tuesday the cache stops answering"),
        images: [
          {
            url: `${PAGE_URL}/og.png`,
            width: OG_IMAGE_WIDTH,
            height: OG_IMAGE_HEIGHT,
            alt: `${post.link.title}, shared from Acme on Reintersect`,
          },
        ],
      },
    });
    expect(meta.openGraph).not.toHaveProperty("videos");
  });

  it("offers the compact card to players and oEmbed consumers", () => {
    const meta = publicLinkMetaTags({ link: post, ...PAGE });

    expect(meta.twitter).toMatchObject({
      cardType: "summary_large_image",
      image: `${PAGE_URL}/og.png`,
      player: `https://shared.reintersect.test/embed/post/${TOKEN}`,
      playerWidth: 560,
      playerHeight: 188,
    });
    expect(meta.additionalLinkTags).toStrictEqual([
      {
        rel: "alternate",
        type: "application/json+oembed",
        href: OEMBED_URL,
        title: post.link.title,
      },
    ]);
  });

  it("leaves the theme colour to the page frame so a snapshot names it once", () => {
    expect(publicLinkMetaTags({ link: post, ...PAGE })).not.toHaveProperty("additionalMetaTags");
  });

  it("falls back to who shared it when the snapshot has no excerpt", () => {
    const blank = {
      ...decision,
      payload: { ...decision.payload, decision: { ...decision.payload.decision, summary: "" } },
    };
    const quiet = { ...chat, payload: { ...chat.payload, turns: [] } };

    expect(publicLinkMetaTags({ link: blank, ...PAGE }).description).toBe(
      "A decision shared from Acme.",
    );
    expect(publicLinkMetaTags({ link: quiet, ...PAGE }).description).toBe(
      "A chat with Claude Code, shared from Acme.",
    );
  });

  it("describes a passport by its bearer's current name and workspace", () => {
    const renamed = { ...passport, sharer: { ...passport.sharer, name: "Ada Lovelace" } };

    expect(publicLinkMetaTags({ link: renamed, ...PAGE }).description).toBe(
      "Ada Lovelace's passport: everything around them in Acme.",
    );
  });

  it("titles a passport by its bearer's live name, like its card and oEmbed", () => {
    const renamed = livePassportLink({
      ...passport,
      sharer: { ...passport.sharer, name: "Ada Lovelace" },
    });
    const meta = publicLinkMetaTags({ link: renamed, ...PAGE });

    expect(meta).toMatchObject({
      title: "Ada Lovelace | Reintersect",
      openGraph: {
        title: "Ada Lovelace",
        images: [{ alt: "Ada Lovelace, shared from Acme on Reintersect" }],
      },
    });
    expect(meta.additionalLinkTags).toMatchObject([{ title: "Ada Lovelace" }]);
  });
});

describe("publicLinkStateMeta", () => {
  it("points a dead link at the unavailable card", () => {
    const meta = publicLinkStateMeta({
      state: "Missing",
      shareOrigin: SHARE_ORIGIN,
      pagePath: PAGE.pagePath,
    });

    expect(meta).toMatchObject({
      title: "This link isn't available | Reintersect",
      robots: SHARED_ROBOTS,
      openGraph: {
        url: PAGE_URL,
        images: [
          {
            url: "https://shared.reintersect.test/og/link-unavailable.png",
            alt: "This link isn't available",
          },
        ],
      },
      twitter: { image: "https://shared.reintersect.test/og/link-unavailable.png" },
      additionalMetaTags: [{ name: "theme-color", content: PUBLIC_LINK_THEME_COLOR }],
    });
  });

  it("says a failed load is temporary", () => {
    const meta = publicLinkStateMeta({
      state: "Unavailable",
      shareOrigin: SHARE_ORIGIN,
      pagePath: PAGE.pagePath,
    });

    expect(meta.title).toBe("Couldn't load this page | Reintersect");
    expect(meta.description).toBe("This is usually temporary. Try again in a moment.");
  });
});
