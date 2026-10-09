import type { PublicLinkPageState } from "$lib/publicLinks/types";
import { m } from "@reintersect/copy/messages";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
import PublicLinkEmbedCard from "./PublicLinkEmbedCard.svelte";

const PAGE_PATH = "/decision/q3Vb8Zp1-xY_4mT0wLr9sKc2dNe7hJa5uGf6iOo8PzE";

const renderCard = (state: PublicLinkPageState) =>
  render(PublicLinkEmbedCard, {
    props: { state, pagePath: PAGE_PATH, backendUrl: "https://api.reintersect.test" },
  }).body.replaceAll(/<!--[\s\S]*?-->/gu, "");

describe("PublicLinkEmbedCard on the server", () => {
  it("renders the whole card as one link to the page in a new tab", () => {
    const { decision } = PUBLIC_LINK_STORY_FIXTURES;
    const html = renderCard({ _tag: "Ready", link: decision });

    expect(html.match(/<a\s/gu)).toHaveLength(1);
    expect(html).toContain(`href="${PAGE_PATH}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener"');
    expect(html).toContain(
      `aria-label="${m.public_links_viewer_embed_open_label({ title: decision.link.title })}"`,
    );
    expect(html).toContain(decision.link.title);
    expect(html).toContain(decision.payload.decision.summary.trim());
    expect(html).toContain(m.public_links_viewer_og_decision());
    expect(html).toContain("size-1.5 rounded-full");
    expect(html).toContain("data-embed-card");
  });

  it("leaves the accent mark off a post", () => {
    const html = renderCard({ _tag: "Ready", link: PUBLIC_LINK_STORY_FIXTURES.post });

    expect(html).not.toContain("size-1.5 rounded-full");
  });

  it("names a passport's bearer, labels it and counts what is on the map", () => {
    const { passport } = PUBLIC_LINK_STORY_FIXTURES;
    const html = renderCard({ _tag: "Ready", link: passport });

    expect(html).toContain(passport.link.title);
    expect(html).toContain(m.public_links_viewer_og_passport());
    expect(html).toContain("size-1.5 rounded-full");
    expect(html).toContain(
      m.passport_readout_things({ count: passport.payload.passport.readout.things }),
    );
  });

  it("shows a missing link in the same frame without a link", () => {
    const html = renderCard({ _tag: "Missing" });

    expect(html).not.toMatch(/<a\s/u);
    expect(html).toContain("data-embed-card");
    expect(html).toContain(m.public_links_viewer_missing_title());
  });
});
