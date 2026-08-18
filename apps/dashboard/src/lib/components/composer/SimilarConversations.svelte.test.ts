// @vitest-environment jsdom

import type { SimilarConversationHit } from "./similarConversationsQuery";
import { flushSync, mount, unmount } from "svelte";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import SimilarConversationsHarness from "./SimilarConversationsHarness.test.svelte";

const mocks = vi.hoisted(() => ({ capture: vi.fn() }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

const mounted: Array<ReturnType<typeof mount>> = [];

beforeAll(() => {
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value: () =>
      ({
        cancel: () => undefined,
        currentTime: 0,
        effect: null,
        onfinish: null,
        playState: "finished",
      }) as unknown as Animation,
  });
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    value: () => [],
  });
});

const hit = (id: string, rankingScore: number): SimilarConversationHit => ({
  id,
  betterTitle: `Conversation ${id}`,
  circle: { emoji: "💬", id: "circle-1", name: "Product", slug: "product" },
  titleWithoutMarkdown: `Conversation ${id}`,
  _rankingScore: rankingScore,
});

const mountHarness = () => {
  const harness = mount(SimilarConversationsHarness, { target: document.body });
  mounted.push(harness);
  flushSync();
  return harness;
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterAll(() => {
  Reflect.deleteProperty(Element.prototype, "animate");
  Reflect.deleteProperty(Element.prototype, "getAnimations");
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("SimilarConversations", () => {
  it("reports each conversation only the first time it is shown", () => {
    const harness = mountHarness();
    const first = hit("first", 0.9);
    const second = hit("second", 0.8);
    const third = hit("third", 0.7);

    harness.show([first, second]);
    flushSync();
    harness.show([second, third]);
    flushSync();
    harness.show([first, second, third]);
    flushSync();

    expect(mocks.capture).toHaveBeenCalledTimes(2);
    expect(mocks.capture).toHaveBeenNthCalledWith(1, "similar_conversations_shown", {
      circle_id: "circle-1",
      result_count: 2,
      results: [
        { post_id: "first", post_circle_id: "circle-1", rank: 0, ranking_score: 0.9 },
        { post_id: "second", post_circle_id: "circle-1", rank: 1, ranking_score: 0.8 },
      ],
    });
    expect(mocks.capture).toHaveBeenNthCalledWith(2, "similar_conversations_shown", {
      circle_id: "circle-1",
      result_count: 2,
      results: [{ post_id: "third", post_circle_id: "circle-1", rank: 1, ranking_score: 0.7 }],
    });
  });
});
