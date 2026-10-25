import type { VoiceMemoSource } from "$lib/components/circleChat/tray/types";
import { Array } from "effect";
import { flushSync } from "svelte";
import { describe, expect, it } from "vitest";
import { paneMessageRow } from "$lib/components/circleChat/rows";
import {
  type FixturePerson,
  memberIdOf,
  messageSource,
} from "$lib/story/chatPlayground/chatRowFixtures";
import { PaneMemoTopics, type PaneTopicEvent } from "./paneMemoTopics.svelte";

const THEO: FixturePerson = { id: "theo", name: "Theo Lindqvist", kind: "member" };
const CONTEXT = { viewerId: memberIdOf("theo"), teamSlug: "launch" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");
const PANE_POST_ID = "post-video";

const memo = (topicPostIds: ReadonlyArray<string>): VoiceMemoSource => ({
  id: "memo-1",
  fileUploadId: "upload-1",
  senderMemberId: memberIdOf("theo"),
  durationMs: 42_000,
  status: "ready",
  summary: null,
  speakers: [],
  segments: [],
  topicEvents: Array.map(topicPostIds, (rootPostId, voiceMemoTopicIndex) => ({
    rootPostId,
    voiceMemoTopicIndex,
  })),
});

const replyEvent = (id: string, topicPostIds: ReadonlyArray<string> = []): PaneTopicEvent => ({
  id: `event-${id}`,
  replyId: id,
  reply: {
    ...messageSource({
      id,
      person: THEO,
      text: "Recorded a memo",
      createdAt: AT,
      postId: PANE_POST_ID,
      filing: "machine",
    }),
    voiceMemos: [memo(topicPostIds)],
  },
});

const titled = (postId: string, title: string) => ({
  card: { id: postId, titleText: title },
  label: {
    postId,
    title,
    circleName: "Launch",
    circleEmoji: "🚀",
    href: `/circles/launch/conversation/${postId}`,
  },
  settled: true,
});

const GONE = { card: undefined, label: null, settled: true };

interface MountOptions {
  readonly firstEvents: () => ReadonlyArray<PaneTopicEvent>;
  readonly landed: () => boolean;
}

const mountTopics = (options: MountOptions) => {
  const holder: { topics?: PaneMemoTopics } = {};
  const cleanup = $effect.root(() => {
    holder.topics = new PaneMemoTopics(options);
  });

  if (holder.topics === undefined) throw new Error("PaneMemoTopics did not mount");

  return { topics: holder.topics, cleanup };
};

describe("PaneMemoTopics", () => {
  it("holds the pane until the first page's memo titles settle, then carries them on the row", () => {
    const opener = replyEvent("m-1", [PANE_POST_ID, "post-pricing", "post-gone"]);
    const { topics, cleanup } = mountTopics({ firstEvents: () => [opener], landed: () => true });

    expect(topics.relatedIds).toEqual(["post-pricing", "post-gone"]);
    expect(topics.holding).toBe(true);

    topics.reads.register("post-pricing", titled("post-pricing", "Q4 pricing floor"));

    expect(topics.holding).toBe(true);

    topics.reads.register("post-gone", GONE);

    expect(topics.holding).toBe(false);
    expect(topics.decorate(paneMessageRow(opener, CONTEXT), opener)).toMatchObject({
      messageId: "m-1",
      memoTopics: [{ postId: "post-pricing", title: "Q4 pricing floor" }],
    });
    cleanup();
  });

  it("keeps the pane held until its first page lands, even with no memos", () => {
    const gate = $state({ landed: false });
    const { topics, cleanup } = mountTopics({ firstEvents: () => [], landed: () => gate.landed });

    expect(topics.holding).toBe(true);

    gate.landed = true;

    expect(topics.holding).toBe(false);
    cleanup();
  });

  it("holds a memo row that arrives after the pane opened until its titles settle", () => {
    const plain = replyEvent("m-1");
    const late = replyEvent("m-2", [PANE_POST_ID, "post-pricing"]);
    const list = $state({ loadedRows: [plain], navigationKey: null });
    const { topics, cleanup } = mountTopics({ firstEvents: () => [plain], landed: () => true });

    flushSync();
    topics.connect({ controller: () => list, permalink: () => null });
    list.loadedRows = [plain, late];

    expect(topics.holding).toBe(false);
    expect([...topics.heldKeys]).toEqual(["m-2"]);
    expect(topics.decorate(paneMessageRow(late, CONTEXT), late)).toBeNull();

    topics.reads.register("post-pricing", titled("post-pricing", "Q4 pricing floor"));

    expect([...topics.heldKeys]).toEqual([]);
    expect(topics.decorate(paneMessageRow(late, CONTEXT), late)).toMatchObject({
      memoTopics: [{ postId: "post-pricing", title: "Q4 pricing floor" }],
    });
    cleanup();
  });

  it("never holds the row the pane is navigating to", () => {
    const target = replyEvent("m-3", [PANE_POST_ID, "post-pricing"]);
    const { topics, cleanup } = mountTopics({ firstEvents: () => [], landed: () => true });

    topics.connect({
      controller: () => ({ loadedRows: [target], navigationKey: null }),
      permalink: () => "m-3",
    });

    expect([...topics.heldKeys]).toEqual([]);
    cleanup();
  });

  it("keeps a painted row on screen while its memo's new topics load", () => {
    const painted = replyEvent("m-4");
    const filed = replyEvent("m-4", [PANE_POST_ID, "post-pricing"]);
    const list = $state({ loadedRows: [painted], navigationKey: null });
    const { topics, cleanup } = mountTopics({ firstEvents: () => [], landed: () => true });

    topics.connect({ controller: () => list, permalink: () => null });

    const shown = topics.decorate(paneMessageRow(painted, CONTEXT), painted);

    list.loadedRows = [filed];

    expect([...topics.heldKeys]).toEqual([]);
    expect(topics.decorate(paneMessageRow(filed, CONTEXT), filed)).toBe(shown);
    cleanup();
  });
});
