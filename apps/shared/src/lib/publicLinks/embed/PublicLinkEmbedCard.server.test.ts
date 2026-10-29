import type { PublicLinkPageState, PublicLinkWire } from "$lib/publicLinks/types";
import { m } from "@reintersect/copy/messages";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import { PUBLIC_CHAT_STORY_FIXTURES } from "$lib/publicLinks/publicChatStoryFixture";
import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
import { PUBLIC_STORY_STORY_FIXTURES } from "$lib/publicLinks/publicStoryStoryFixture";
import PublicLinkEmbedCard from "./PublicLinkEmbedCard.svelte";

const PAGE_PATH = "/decision/q3Vb8Zp1-xY_4mT0wLr9sKc2dNe7hJa5uGf6iOo8PzE";

const LOGO = "https://cdn.reintersect.test/logos/acme.png";

const renderCard = (state: PublicLinkPageState, loadedImages: ReadonlyArray<string> = []) =>
  render(PublicLinkEmbedCard, {
    props: { state, pagePath: PAGE_PATH, backendUrl: "https://api.reintersect.test", loadedImages },
  }).body.replaceAll(/<!--[\s\S]*?-->/gu, "");

const withLogo = (link: PublicLinkWire): PublicLinkPageState => ({
  _tag: "Ready",
  link: { ...link, workspace: { ...link.workspace, logoUrl: LOGO } },
});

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

  it("titles a shared message by its author and shows its words once", () => {
    const { message } = PUBLIC_CHAT_STORY_FIXTURES;
    const html = renderCard({ _tag: "Ready", link: message });
    const title = m.public_links_viewer_message_title({
      name: message.payload.message.author.name,
    });

    expect(html).toContain(`aria-label="${m.public_links_viewer_embed_open_label({ title })}"`);
    expect(html.split("Shipping Thursday works.")).toHaveLength(2);
    expect(html).not.toContain("size-1.5 rounded-full");
  });

  it("marks an outcome with its status in the accent and counts a whole conversation", () => {
    const { conversation, outcome } = PUBLIC_CHAT_STORY_FIXTURES;
    const whole = renderCard({ _tag: "Ready", link: conversation });
    const agreed = renderCard({ _tag: "Ready", link: outcome });

    expect(whole).toContain(conversation.link.title);
    expect(whole).toContain(m.common_counts_messages({ count: 7 }));
    expect(whole).not.toContain("size-1.5 rounded-full");
    expect(agreed).toContain(
      "Ship the pricing page on Thursday with the new annual discount copy.",
    );
    expect(agreed).toContain("size-1.5 rounded-full");
    expect(agreed).not.toContain(m.common_counts_messages({ count: 7 }));
  });

  it("labels a story, says where it stands and where it is in the loop", () => {
    const { story } = PUBLIC_STORY_STORY_FIXTURES;
    const html = renderCard({ _tag: "Ready", link: story });

    expect(html).toContain(
      `aria-label="${m.public_links_viewer_embed_open_label({ title: "Mobile app launch" })}"`,
    );
    expect(html).toContain(story.payload.masthead.whereStands);
    expect(html).toContain(m.public_links_viewer_og_story());
    expect(html).toContain(m.circle_chat_status_phase({ phase: "doing" }));
    expect(html).toContain("size-1.5 rounded-full");
  });

  it("draws the workspace logo the server could load", () => {
    const html = renderCard(withLogo(PUBLIC_LINK_STORY_FIXTURES.decision), [LOGO]);

    expect(html).toContain(`src="${LOGO}"`);
  });

  it("draws the workspace initials, never a broken image, when the logo didn't load", () => {
    const { decision } = PUBLIC_LINK_STORY_FIXTURES;
    const html = renderCard(withLogo(decision));

    expect(html).not.toContain(LOGO);
    expect(html).toContain(`aria-label="${decision.workspace.name}"`);
    expect(html).toMatch(/>\s*AC\s*</u);
  });

  it("shows a missing link in the same frame without a link", () => {
    const html = renderCard({ _tag: "Missing" });

    expect(html).not.toMatch(/<a\s/u);
    expect(html).toContain("data-embed-card");
    expect(html).toContain(m.public_links_viewer_missing_title());
  });
});
