import type { WorkspacePublicRecap } from "$lib/components/publicLinks/types";
import type { PublicLinkRow, PublicRecapRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { DateTime, Option } from "effect";
import { describe, expect, it } from "vitest";
import { publicLinkItem, publicRecapItem, workspaceRecapItem } from "./publicLinkListItems";

const ORIGIN = "https://shared.example.com";

const TOKEN = "a".repeat(43);

const TEAM = { slug: "product", name: "Product", emoji: "🦊" };

const VIEWER = "member-1";

const link = (overrides: Partial<PublicLinkRow> & Pick<PublicLinkRow, "id" | "kind">) => ({
  token: TOKEN,
  title: "Pricing for the beta",
  postId: "post-1",
  agentConversationId: null,
  createdAt: 1000,
  snapshotAt: 1000,
  team: TEAM,
  createdBy: null,
  ...overrides,
});

const recap = (overrides: Partial<PublicRecapRow> = {}) => ({
  id: "call-1",
  postId: "post-9",
  title: "Weekly sync",
  recapShareToken: "recap-token",
  recapSharedAt: 2000,
  createdAt: 500,
  team: TEAM,
  ...overrides,
});

const workspaceRecap = (overrides: Partial<WorkspacePublicRecap> = {}) => ({
  callId: "call-7",
  token: "recap-token",
  title: "Board prep",
  sharedAt: DateTime.unsafeMake(2500),
  sharedBy: { memberId: "member-2", name: "Theo Laurent", image: null, imageTransformedAt: null },
  circle: null,
  ...overrides,
});

describe("publicLinkItem", () => {
  it("maps each kind to its public URL and in-app source", () => {
    const items = [
      link({ id: "link-post", kind: "post" }),
      link({ id: "link-decision", kind: "decision" }),
      link({
        id: "link-chat",
        kind: "agentChat",
        postId: null,
        agentConversationId: "conversation-1",
        team: null,
      }),
      link({
        id: "link-passport",
        kind: "passport",
        title: "Ana Kim",
        postId: null,
        passportMemberId: VIEWER,
        team: null,
      }),
    ].map((row) => publicLinkItem({ link: row, origin: ORIGIN, viewerMemberId: VIEWER }));

    expect(
      items.map(({ id, url, sourceHref, circle }) => ({ id, url, sourceHref, circle })),
    ).toEqual([
      {
        id: "link-post",
        url: `${ORIGIN}/post/${TOKEN}`,
        sourceHref: "/circles/product/conversation/post-1",
        circle: { name: "Product", emoji: "🦊" },
      },
      {
        id: "link-decision",
        url: `${ORIGIN}/decision/${TOKEN}`,
        sourceHref: "/circles/product/conversation/post-1",
        circle: { name: "Product", emoji: "🦊" },
      },
      {
        id: "link-chat",
        url: `${ORIGIN}/chat/${TOKEN}`,
        sourceHref: "/agents/conversation-1",
        circle: null,
      },
      {
        id: "link-passport",
        url: `${ORIGIN}/passport/${TOKEN}`,
        sourceHref: "/passport",
        circle: null,
      },
    ]);
  });

  it("maps a chat message and both shapes of a conversation to their URLs and sources", () => {
    const items = [
      link({
        id: "link-message",
        kind: "chatMessage",
        title: "Shipping Thursday works.",
        postId: null,
        messageId: "message-1",
      }),
      link({ id: "link-conversation", kind: "chatConversation", shape: "whole" }),
      link({ id: "link-outcome", kind: "chatConversation", shape: "outcome" }),
    ].map((row) => publicLinkItem({ link: row, origin: ORIGIN, viewerMemberId: VIEWER }));

    expect(
      items.map(({ id, kind, shape, url, sourceHref }) => ({ id, kind, shape, url, sourceHref })),
    ).toEqual([
      {
        id: "link-message",
        kind: "chatMessage",
        shape: "whole",
        url: `${ORIGIN}/message/${TOKEN}`,
        sourceHref: "/circles/product#chat-message-1",
      },
      {
        id: "link-conversation",
        kind: "chatConversation",
        shape: "whole",
        url: `${ORIGIN}/conversation/${TOKEN}`,
        sourceHref: "/circles/product/conversation/post-1",
      },
      {
        id: "link-outcome",
        kind: "chatConversation",
        shape: "outcome",
        url: `${ORIGIN}/conversation/${TOKEN}`,
        sourceHref: "/circles/product/conversation/post-1",
      },
    ]);
  });

  it("names a message that has no text and keeps a message in a circle you cannot open", () => {
    const untitled = publicLinkItem({
      link: link({
        id: "link-file-only",
        kind: "chatMessage",
        title: "  ",
        postId: null,
        messageId: "message-2",
        team: null,
      }),
      origin: ORIGIN,
      viewerMemberId: VIEWER,
    });

    expect(untitled).toMatchObject({
      title: m.public_links_row_untitled_message(),
      sourceHref: null,
      circle: null,
    });
  });

  it("opens only your own passport in Reintersect", () => {
    const passportHref = (viewerMemberId: string | undefined) =>
      publicLinkItem({
        link: link({
          id: "link-passport",
          kind: "passport",
          postId: null,
          passportMemberId: VIEWER,
          team: null,
        }),
        origin: ORIGIN,
        viewerMemberId,
      }).sourceHref;

    expect(passportHref(VIEWER)).toBe("/passport");
    expect(passportHref("member-2")).toBeNull();
    expect(passportHref(undefined)).toBeNull();
  });

  it("keeps a link in a circle you are not in, without a way to open it in Reintersect", () => {
    const item = publicLinkItem({
      link: link({ id: "hidden-post", kind: "post", team: null }),
      origin: ORIGIN,
      viewerMemberId: VIEWER,
    });

    expect(item).toMatchObject({ sourceHref: null, circle: null });
  });

  it("maps a story to its public URL and its page in Reintersect, with its circle if it has one", () => {
    const items = [
      link({ id: "link-story", kind: "story", postId: null, storyId: "story-1" }),
      link({
        id: "link-workspace-story",
        kind: "story",
        title: "  ",
        postId: null,
        storyId: "story-2",
        team: null,
      }),
    ].map((row) => publicLinkItem({ link: row, origin: ORIGIN, viewerMemberId: VIEWER }));

    expect(
      items.map(({ id, kind, title, url, sourceHref, circle }) => ({
        id,
        kind,
        title,
        url,
        sourceHref,
        circle,
      })),
    ).toEqual([
      {
        id: "link-story",
        kind: "story",
        title: "Pricing for the beta",
        url: `${ORIGIN}/story/${TOKEN}`,
        sourceHref: "/stories/story-1",
        circle: { name: "Product", emoji: "🦊" },
      },
      {
        id: "link-workspace-story",
        kind: "story",
        title: m.stories_untitled(),
        url: `${ORIGIN}/story/${TOKEN}`,
        sourceHref: "/stories/story-2",
        circle: null,
      },
    ]);
  });

  it("keeps the first share time apart from the latest snapshot", () => {
    const item = publicLinkItem({
      link: link({ id: "rotated", kind: "post", createdAt: 100, snapshotAt: 5000 }),
      origin: ORIGIN,
      viewerMemberId: VIEWER,
    });

    expect(item).toMatchObject({ sharedAt: 100, snapshotAt: 5000 });
  });

  it("maps the sharer and leaves a bare circle when it has no emoji", () => {
    const item = publicLinkItem({
      link: link({
        id: "link-post",
        kind: "post",
        team: { ...TEAM, emoji: "" },
        createdBy: {
          id: "member-1",
          user: { name: "", firstName: "Ana", lastName: "Kim", image: null },
        },
      }),
      origin: ORIGIN,
      viewerMemberId: VIEWER,
    });

    expect(item).toMatchObject({
      circle: { name: "Product", emoji: null },
      sharer: { memberId: "member-1", name: "Ana Kim", image: null, imageTransformedAt: null },
    });
  });
});

describe("publicRecapItem", () => {
  it("maps a shared recap to its public URL and its summary in Reintersect", () => {
    const item = publicRecapItem(recap(), ORIGIN);

    expect(Option.getOrThrow(item)).toEqual({
      id: "call-1",
      kind: "callRecap",
      shape: "whole",
      title: "Weekly sync",
      url: `${ORIGIN}/call/recap-token`,
      sourceHref: "/circles/product/conversation/post-9/call/call-1/summary",
      circle: { name: "Product", emoji: "🦊" },
      sharedAt: 2000,
      snapshotAt: 2000,
      sharer: null,
    });
  });

  it("names untitled recaps", () => {
    const item = publicRecapItem(recap({ title: "  " }), ORIGIN);

    expect(Option.getOrThrow(item).title).toBe(
      m.calls_recap_call_title_fallback({ noun: "meeting" }),
    );
  });

  it("has nothing to show for a recap without a share token", () => {
    expect(Option.isNone(publicRecapItem(recap({ recapShareToken: null }), ORIGIN))).toBe(true);
  });
});

describe("workspaceRecapItem", () => {
  it("maps a workspace recap with its sharer", () => {
    expect(workspaceRecapItem(workspaceRecap(), ORIGIN)).toEqual({
      id: "call-7",
      kind: "callRecap",
      shape: "whole",
      title: "Board prep",
      url: `${ORIGIN}/call/recap-token`,
      sourceHref: null,
      circle: null,
      sharedAt: 2500,
      snapshotAt: 2500,
      sharer: { memberId: "member-2", name: "Theo Laurent", image: null, imageTransformedAt: null },
    });
  });

  it("names untitled recaps and leaves the sharer out when unknown", () => {
    const item = workspaceRecapItem(
      workspaceRecap({ callId: "call-8", title: null, sharedBy: null }),
      ORIGIN,
    );

    expect(item).toMatchObject({
      title: m.calls_recap_call_title_fallback({ noun: "meeting" }),
      sharer: null,
    });
  });
});
