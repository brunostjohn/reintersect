import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { extractReintersectLinks, reintersectLinkPostId } from "./reintersectLinks";

const origin = "https://app.reintersect.com";
const conversation = `${origin}/circles/product/conversation/post-1`;
const otherConversation = `${origin}/circles/design/conversation/post-2`;
const recap = `${conversation}/call/call-1/summary`;
const token = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";
const share = `https://shared.reintersect.com/call/${token}`;

describe("extractReintersectLinks", () => {
  it("keeps conversation links on the dashboard origin and drops every other origin", () => {
    expect(
      extractReintersectLinks({
        origin,
        texts: [
          `Settled in ${conversation} after review.`,
          "https://staging.reintersect.com/circles/product/conversation/post-9",
          "https://example.test/circles/product/conversation/post-8",
        ],
      }),
    ).toStrictEqual([conversation]);
  });

  it("strips trailing punctuation and markdown parentheses", () => {
    expect(
      extractReintersectLinks({
        origin,
        texts: [`Decided here: ${conversation}.`, `Decided [in the thread](${otherConversation})`],
      }),
    ).toStrictEqual([conversation, otherConversation]);
  });

  it("canonicalises reply hashes and dedupes in first-seen order", () => {
    expect(
      extractReintersectLinks({
        origin,
        texts: [
          `${otherConversation}#reply-reply-1`,
          `${conversation}#reply-reply-2-subreply-reply-3`,
          `${conversation}?from=search`,
          conversation,
        ],
      }),
    ).toStrictEqual([otherConversation, conversation]);
  });

  it("ignores circle, people and agent links", () => {
    expect(
      extractReintersectLinks({
        origin,
        texts: [
          `${origin}/circles/product`,
          `${origin}/people/person-1`,
          `${origin}/agents/conversation-1`,
          origin,
        ],
      }),
    ).toStrictEqual([]);
  });

  it("keeps call and recap links as the recap without their anchors", () => {
    expect(
      extractReintersectLinks({
        origin,
        texts: [
          `Picked up in ${conversation}/call/call-1 today.`,
          `${recap}?segment=12`,
          `${recap}?pane=chat&message=msg-1`,
        ],
      }),
    ).toStrictEqual([recap]);
  });

  it("keeps share links on the share hosts and the given share origin, without anchors", () => {
    expect(
      extractReintersectLinks({
        origin,
        shareOrigin: "http://localhost:5178",
        texts: [
          `See ${share}?segment=4.`,
          `https://dev.shared-internal.corp.reintersect.com/call/${token}`,
          `http://localhost:5178/call/${token}?message=msg-1`,
          `https://shared.example.test/call/${token}`,
          "https://shared.reintersect.com/call/too-short",
        ],
      }),
    ).toStrictEqual([
      share,
      `https://dev.shared-internal.corp.reintersect.com/call/${token}`,
      `http://localhost:5178/call/${token}`,
    ]);
  });

  it("returns nothing when the origin is not a URL", () => {
    expect(
      extractReintersectLinks({ origin: "not-an-origin", texts: [conversation] }),
    ).toStrictEqual([]);
  });
});

describe("reintersectLinkPostId", () => {
  it("reads the post a conversation link points at", () => {
    expect(reintersectLinkPostId(conversation)).toStrictEqual(Option.some("post-1"));
    expect(reintersectLinkPostId(`${conversation}#reply-reply-1`)).toStrictEqual(
      Option.some("post-1"),
    );
  });

  it("reads the conversation a call or recap link belongs to", () => {
    expect(reintersectLinkPostId(`${conversation}/call/call-1`)).toStrictEqual(
      Option.some("post-1"),
    );
    expect(reintersectLinkPostId(`${recap}?segment=3`)).toStrictEqual(Option.some("post-1"));
  });

  it("reads nothing from a link that is not a conversation or a call", () => {
    expect(reintersectLinkPostId(`${origin}/circles/product`)).toStrictEqual(Option.none());
    expect(reintersectLinkPostId(share)).toStrictEqual(Option.none());
    expect(reintersectLinkPostId("not-a-link")).toStrictEqual(Option.none());
  });

  it("reads nothing from a link to a chat message, which has no conversation of its own", () => {
    expect(reintersectLinkPostId(`${origin}/circles/product#chat-message-1`)).toStrictEqual(
      Option.none(),
    );
  });
});
