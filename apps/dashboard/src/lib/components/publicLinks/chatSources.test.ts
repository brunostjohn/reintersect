import { describe, expect, it } from "vitest";
import { postCountsFixture } from "$lib/story/turnStateFixtures";
import {
  type ConversationLinkRow,
  conversationPublicLinkSource,
  type DecisionLinkPost,
  decisionPublicLinkSource,
  messagePublicLinkSource,
} from "./chatSources";

const card = (post: ConversationLinkRow["post"]): ConversationLinkRow => ({
  id: "post-1",
  teamId: "team-1",
  revision: 4,
  phaseChangedAt: 1000,
  post,
});

const POST = {
  ...postCountsFixture({ id: "post-1", commentCount: 12 }),
  currentDecisionId: "decision-1",
  appStreamId: null,
  author: { kind: "agent" },
};

const decisionPost = (overrides: Partial<DecisionLinkPost> = {}): DecisionLinkPost => ({
  id: "post-1",
  teamId: "team-1",
  ...postCountsFixture({ id: "post-1", commentCount: 3 }),
  appStreamId: null,
  fromChat: false,
  author: { kind: "member" },
  ...overrides,
});

describe("decision public link source", () => {
  it("shares the Decision of a written post and of a conversation Reintersect made from chat", () => {
    expect(decisionPublicLinkSource(decisionPost(), "decision-1")).toEqual({
      kind: "decision",
      postId: "post-1",
      teamId: "team-1",
      currentDecisionId: "decision-1",
      unsupported: false,
    });
    expect(
      decisionPublicLinkSource(
        decisionPost({ fromChat: true, author: { kind: "agent" } }),
        "decision-1",
      ).unsupported,
    ).toBe(false);
  });

  it("holds back app posts, other agent posts and a made conversation with nothing public", () => {
    const heldBack = [
      decisionPost({ appStreamId: "stream-1" }),
      decisionPost({ author: { kind: "app" } }),
      decisionPost({ author: { kind: "agent" } }),
      decisionPost({
        fromChat: true,
        author: { kind: "agent" },
        ...postCountsFixture({ id: "post-1", commentCount: 0 }),
      }),
    ].map((post) => decisionPublicLinkSource(post, "decision-1").unsupported);

    expect(heldBack).toEqual([true, true, true, true]);
  });
});

describe("chat public link sources", () => {
  it("reads a message as its own source in its circle", () => {
    expect(messagePublicLinkSource({ messageId: "message-1", editedAt: 2000 }, "team-1")).toEqual({
      kind: "chatMessage",
      messageId: "message-1",
      teamId: "team-1",
      editedAt: 2000,
      unsupported: false,
    });
  });

  it("reads a conversation from its card, Reintersect-made conversations included", () => {
    expect(conversationPublicLinkSource(card(POST))).toEqual({
      kind: "chatConversation",
      postId: "post-1",
      teamId: "team-1",
      messageCount: 12,
      cardRevision: 4,
      phaseChangedAt: 1000,
      currentDecisionId: "decision-1",
      unsupported: false,
    });
  });

  it("holds back a conversation whose post has not loaded or belongs to an app stream", () => {
    expect(conversationPublicLinkSource(card(undefined))).toMatchObject({
      messageCount: 0,
      currentDecisionId: null,
      unsupported: true,
    });
    expect(
      conversationPublicLinkSource(card({ ...POST, appStreamId: "stream-1" })).unsupported,
    ).toBe(true);
  });

  it("holds back a Reintersect-made conversation with no message the public can see", () => {
    const silent = { ...POST, ...postCountsFixture({ id: "post-1", commentCount: 0 }) };

    expect(conversationPublicLinkSource(card(silent)).unsupported).toBe(true);
    expect(
      conversationPublicLinkSource(card({ ...silent, author: { kind: "member" } })).unsupported,
    ).toBe(false);
  });

  it("counts a conversation that has not moved to post counts from its legacy column", () => {
    const legacy = { ...POST, legacyCommentCount: 7, counts: undefined };

    expect(conversationPublicLinkSource(card(legacy)).messageCount).toBe(7);
  });
});
