import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { publicLinkMetaTags } from "./meta";
import { PUBLIC_CHAT_STORY_FIXTURES } from "./publicChatStoryFixture";

const { message, messageWithoutText, conversation, emptyConversation, outcome, outcomeWaiting } =
  PUBLIC_CHAT_STORY_FIXTURES;

const SHARE_ORIGIN = "https://shared.reintersect.test/";

const TOKEN = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

const pageOf = (segment: "message" | "conversation") => {
  const pageUrl = `https://shared.reintersect.test/${segment}/${TOKEN}`;

  return {
    pageUrl,
    shareOrigin: SHARE_ORIGIN,
    pagePath: `/${segment}/${TOKEN}`,
    embedPath: `/embed/${segment}/${TOKEN}`,
    oembedUrl: `https://shared.reintersect.test/oembed?url=${encodeURIComponent(pageUrl)}&format=json`,
  };
};

const metaOf = (
  link: Parameters<typeof publicLinkMetaTags>[0]["link"],
  segment: "message" | "conversation",
) => {
  const { pageUrl, ...page } = pageOf(segment);

  return { pageUrl, meta: publicLinkMetaTags({ link, ...page }) };
};

describe("publicLinkMetaTags for a chat message", () => {
  it("titles the page with the message's author and describes it with the message's words", () => {
    const title = m.public_links_viewer_message_title({
      name: message.payload.message.author.name,
    });
    const { meta, pageUrl } = metaOf(message, "message");

    expect(meta).toMatchObject({
      title: `${title} | Reintersect`,
      canonical: pageUrl,
      description: "Shipping Thursday works. I'll have the pricing copy in by Wednesday.",
      openGraph: {
        type: "article",
        title,
        images: [{ url: `${pageUrl}/og.png`, alt: `${title}, shared from Acme on Reintersect` }],
      },
      twitter: {
        cardType: "summary_large_image",
        player: `https://shared.reintersect.test/embed/message/${TOKEN}`,
      },
    });
    expect(meta.additionalLinkTags).toMatchObject([
      { rel: "alternate", type: "application/json+oembed", title },
    ]);
  });

  it("names the author and where it came from when the message has no text", () => {
    const title = m.public_links_viewer_message_title({ name: "Theo Park" });
    const { meta } = metaOf(messageWithoutText, "message");

    expect(meta).toMatchObject({
      title: `${title} | Reintersect`,
      description: "A message shared from Acme.",
      openGraph: { title },
    });
    expect(meta.additionalLinkTags).toMatchObject([{ title }]);
  });
});

describe("publicLinkMetaTags for a chat conversation", () => {
  it("describes a whole conversation by where it stands", () => {
    const { meta, pageUrl } = metaOf(conversation, "conversation");

    expect(meta).toMatchObject({
      title: `${conversation.link.title} | Reintersect`,
      canonical: pageUrl,
      description: conversation.payload.card.whereStands,
      twitter: { player: `https://shared.reintersect.test/embed/conversation/${TOKEN}` },
    });
    expect(metaOf(emptyConversation, "conversation").meta.description).toBe(
      "A conversation shared from Acme.",
    );
  });

  it("describes an outcome by what was agreed, or says what the page is", () => {
    expect(metaOf(outcome, "conversation").meta.description).toBe(
      outcome.payload.card.agreed?.statement,
    );
    expect(metaOf(outcomeWaiting, "conversation").meta.description).toBe(
      "What came of a conversation in Acme.",
    );
  });
});
