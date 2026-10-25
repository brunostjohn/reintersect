import type { MessageSource, StreamSource } from "$lib/components/circleChat/rowSources";
import { describe, expect, it } from "vitest";
import { streamLabel, streamRow } from "$lib/components/circleChat/rows";
import {
  cardRow,
  type FixturePerson,
  memberIdOf,
  messageEntry,
  messageSource,
} from "$lib/story/chatPlayground/chatRowFixtures";
import { StreamCards } from "./streamCards.svelte";

const THEO: FixturePerson = { id: "theo", name: "Theo Lindqvist", kind: "member" };
const CONTEXT = { viewerId: memberIdOf("theo"), teamSlug: "launch" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");
const MINUTE = 60_000;

const VIDEO = cardRow({
  conversation: "video",
  title: "Launch video",
  titleSource: "machine",
  phase: "discussing",
  phaseSource: "machine",
  phaseChangedAt: AT,
  createdAt: AT,
  lastMessageAt: AT,
  whereStands: null,
  starter: THEO,
  members: [],
  statusChanges: [],
  commentCount: 2,
  agreed: null,
  decided: false,
});

const filed = (overrides: Partial<MessageSource> = {}): StreamSource =>
  messageEntry("entry-1", {
    ...messageSource({
      id: "m-1",
      person: THEO,
      text: "Final cut is up",
      createdAt: AT,
      postId: VIDEO.id,
      filing: "machine",
    }),
    ...overrides,
  });

const mountCards = (entries: ReadonlyArray<StreamSource>) => {
  const holder: { cards?: StreamCards } = {};
  const cleanup = $effect.root(() => {
    holder.cards = new StreamCards({
      entries: () => entries,
      keyOf: (entry) => entry.message?.id ?? entry.id,
      landing: () => false,
      target: () => null,
    });
  });

  if (holder.cards === undefined) throw new Error("StreamCards did not mount");

  return { cards: holder.cards, cleanup };
};

describe("StreamCards", () => {
  it("holds a filed row out of the window until its card read settles, then labels it", () => {
    const entry = filed();
    const { cards, cleanup } = mountCards([entry]);
    const read = { card: VIDEO, label: streamLabel(VIDEO, CONTEXT), settled: false };
    cards.conversations.register(VIDEO.id, read);

    expect(cards.decorate(streamRow(entry, CONTEXT), entry)).toBeNull();
    expect([...cards.heldKeys]).toEqual(["m-1"]);

    read.settled = true;

    expect(cards.decorate(streamRow(entry, CONTEXT), entry)).toMatchObject({
      kind: "message",
      conversation: { conversationId: VIDEO.id, title: "Launch video" },
    });
    cleanup();
  });

  it("paints a settled read with no card unlabelled, as a missing card always has", () => {
    const entry = filed();
    const { cards, cleanup } = mountCards([entry]);
    cards.conversations.register(VIDEO.id, { card: undefined, label: null, settled: true });

    expect(cards.decorate(streamRow(entry, CONTEXT), entry)).toMatchObject({
      kind: "message",
      conversation: null,
    });
    cleanup();
  });

  it("links a proactive message's related conversation from its own read", () => {
    const entry = filed({
      postId: null,
      filing: "machine",
      proactive: {
        id: "proactive-1",
        kind: "same_topic",
        citations: [],
        dismissedAt: null,
        feedback: null,
        relatedPostId: "post-soc2",
      },
    });
    const { cards, cleanup } = mountCards([entry]);
    const related = {
      postId: "post-soc2",
      title: "SOC 2 evidence",
      circleName: "Leadership",
      circleEmoji: "🧭",
      href: "/circles/leadership/conversation/post-soc2",
    };

    expect(cards.relatedIds).toEqual(["post-soc2"]);
    expect(cards.decorate(streamRow(entry, CONTEXT), entry)).toBeNull();

    cards.related.register("post-soc2", {
      card: { id: "post-soc2", titleText: "SOC 2 evidence" },
      label: related,
      settled: true,
    });

    expect(cards.decorate(streamRow(entry, CONTEXT), entry)).toMatchObject({
      proactive: { id: "proactive-1", related },
    });
    cleanup();
  });

  it("holds a memo until its topic conversations' titles settle, then carries them on the row", () => {
    const entry = filed({
      voiceMemos: [
        {
          id: "memo-1",
          fileUploadId: "upload-1",
          senderMemberId: memberIdOf("theo"),
          durationMs: 42_000,
          status: "ready",
          summary: null,
          speakers: [],
          segments: [],
          topicEvents: [
            { rootPostId: VIDEO.id, voiceMemoTopicIndex: 0 },
            { rootPostId: "post-pricing", voiceMemoTopicIndex: 1 },
            { rootPostId: "post-gone", voiceMemoTopicIndex: 2 },
          ],
        },
      ],
    });
    const { cards, cleanup } = mountCards([entry]);
    const pricing = {
      postId: "post-pricing",
      title: "Q4 pricing floor",
      circleName: "Launch",
      circleEmoji: "🚀",
      href: "/circles/launch/conversation/post-pricing",
    };
    cards.conversations.register(VIDEO.id, {
      card: VIDEO,
      label: streamLabel(VIDEO, CONTEXT),
      settled: true,
    });

    expect(cards.relatedIds).toEqual(["post-pricing", "post-gone"]);
    expect(cards.decorate(streamRow(entry, CONTEXT), entry)).toBeNull();
    expect([...cards.heldKeys]).toEqual(["m-1"]);

    cards.related.register("post-pricing", {
      card: { id: "post-pricing", titleText: "Q4 pricing floor" },
      label: pricing,
      settled: true,
    });
    cards.related.register("post-gone", { card: undefined, label: null, settled: true });

    expect(cards.decorate(streamRow(entry, CONTEXT), entry)).toMatchObject({
      memoTopics: [{ postId: "post-pricing", title: "Q4 pricing floor" }],
    });
    expect([...cards.heldKeys]).toEqual([]);
    cleanup();
  });

  it("marks the message that opened its conversation from the card's creation time", () => {
    const opener = filed();
    const later = filed({ id: "m-2", createdAt: AT + MINUTE });
    const { cards, cleanup } = mountCards([opener, later]);
    cards.conversations.register(VIDEO.id, {
      card: VIDEO,
      label: streamLabel(VIDEO, CONTEXT),
      settled: true,
    });

    expect(cards.conversationIds).toEqual([VIDEO.id]);
    expect(cards.startsConversation(opener)).toBe(true);
    expect(cards.startsConversation(later)).toBe(false);
    cleanup();
  });
});
