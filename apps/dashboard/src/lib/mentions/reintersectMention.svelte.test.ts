import type { MentionPinnedItems } from "@reintersect/tiptap-svelte";
import type { ReintersectMentionOptions } from "./reintersectMention.svelte";
import { m } from "@reintersect/copy/messages";
import { REINTERSECT_MENTION_ID, REINTERSECT_MENTION_TEXT } from "@reintersect/tiptap/isomorphic";
import { getMentionPinnedItems } from "@reintersect/tiptap-svelte";
import { flushSync, mount, setContext, unmount } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import ReintersectMentionSealHarness from "./ReintersectMentionSealHarness.test.svelte";
import { provideReintersectMention, ReintersectMentionItems } from "./reintersectMention.svelte";

const mocks = vi.hoisted(() => ({
  pinnedKey: Symbol.for("@reintersect/tiptap/mention-pinned-items"),
  flag: { flagValue: true },
  gate: { blockedBy: undefined as "none" | "stale" | "missingForModel" | undefined },
  noun: { lower: "agent", lowerPlural: "agents" },
  capture: vi.fn(),
  setPinned: vi.fn(),
}));

vi.mock("$lib/components/agents/hooks", () => ({ useModelProviderGate: () => mocks.gate }));
vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({ useFeatureFlag: () => mocks.flag }));
vi.mock("$lib/preferences", () => ({ useAgentNoun: () => mocks.noun }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("@reintersect/tiptap-svelte", () => ({
  setMentionPinnedItems: mocks.setPinned,
  getMentionPinnedItems: (contexts: ReadonlyMap<unknown, unknown>) =>
    contexts.get(mocks.pinnedKey) as MentionPinnedItems | undefined,
}));

const withRoot = <T>(create: () => T) => {
  const holder: { value?: T } = {};
  const cleanup = $effect.root(() => {
    holder.value = create();
  });
  onTestFinished(cleanup);
  flushSync();

  if (holder.value === undefined) throw new Error("Missing Reintersect mention items");

  return holder.value;
};

const createItems = (options: ReintersectMentionOptions = { surface: "reply" }) =>
  withRoot(() => new ReintersectMentionItems(options));

beforeEach(() => {
  mocks.flag.flagValue = true;
  mocks.gate.blockedBy = undefined;
  mocks.noun.lower = "agent";
  mocks.noun.lowerPlural = "agents";
  mocks.capture.mockReset();
  mocks.setPinned.mockReset();
});

describe("ReintersectMentionItems", () => {
  it("offers Reintersect as the only pinned item when the flag is on", () => {
    const reintersect = createItems();

    expect(reintersect.enabled).toBe(true);
    expect(reintersect.items).toEqual([
      {
        id: REINTERSECT_MENTION_ID,
        type: "reintersect",
        text: REINTERSECT_MENTION_TEXT,
        subtitle: m.mentions_reintersect_subtitle(),
        keywords: ["agent", "agents"],
      },
    ]);
  });

  it("offers nothing when the flag is off", () => {
    mocks.flag.flagValue = false;

    const reintersect = createItems();

    expect(reintersect.enabled).toBe(false);
    expect(reintersect.items).toEqual([]);
  });

  it.each([
    { blockedBy: undefined, subtitle: m.mentions_reintersect_subtitle(), ready: true },
    { blockedBy: "none", subtitle: m.mentions_reintersect_subtitle_no_model(), ready: false },
    { blockedBy: "stale", subtitle: m.mentions_reintersect_subtitle_stale(), ready: false },
  ] as const)("describes the $blockedBy model gate", ({ blockedBy, subtitle, ready }) => {
    mocks.gate.blockedBy = blockedBy;

    const reintersect = createItems();

    expect(reintersect.subtitle).toBe(subtitle);
    expect(reintersect.items[0]?.subtitle).toBe(subtitle);
    expect(reintersect.modelReady).toBe(ready);
  });

  it("keeps the item selectable when no model is connected", () => {
    mocks.gate.blockedBy = "none";

    const reintersect = createItems();

    expect(reintersect.items).toHaveLength(1);
  });

  it("matches the member's own agent noun", () => {
    mocks.noun.lower = "meeseeks";
    mocks.noun.lowerPlural = "meeseeks";

    const reintersect = createItems();

    expect(reintersect.keywords).toEqual(["meeseeks", "meeseeks"]);
    expect(reintersect.items[0]?.keywords).toEqual(["meeseeks", "meeseeks"]);
  });

  it.each([
    { surface: "reply", method: "picked", blockedBy: undefined, modelReady: true },
    { surface: "conversation", method: "typed", blockedBy: "none", modelReady: false },
    { surface: "reply", method: "typed", blockedBy: "stale", modelReady: false },
  ] as const)(
    "captures a $method insertion on the $surface surface",
    ({ surface, method, blockedBy, modelReady }) => {
      mocks.gate.blockedBy = blockedBy;

      const reintersect = createItems({ surface });
      const [item] = reintersect.items;

      if (!item) throw new Error("Missing Reintersect item");

      reintersect.onInserted(item, method);

      expect(mocks.capture).toHaveBeenCalledOnce();
      expect(mocks.capture).toHaveBeenCalledWith("reintersect_mention_inserted", {
        mention_surface: surface,
        model_ready: modelReady,
        method,
      });
    },
  );

  it("never lets an analytics failure escape the insertion", () => {
    mocks.capture.mockImplementation(() => {
      throw new Error("PostHog unavailable");
    });

    const reintersect = createItems();
    const [item] = reintersect.items;

    if (!item) throw new Error("Missing Reintersect item");

    expect(() => reintersect.onInserted(item, "picked")).not.toThrow();
    expect(mocks.capture).toHaveBeenCalledOnce();
  });
});

describe("provideReintersectMention", () => {
  it("publishes live pinned items and the instance's insertion handler", () => {
    const reintersect = withRoot(() => provideReintersectMention({ surface: "conversation" }));
    const pinned: MentionPinnedItems = mocks.setPinned.mock.calls[0]?.[0];

    expect(mocks.setPinned).toHaveBeenCalledOnce();
    expect(pinned.items).toBe(reintersect.items);
    expect(pinned.onInserted).toBe(reintersect.onInserted);
  });
});

describe("sealMentionPinnedItems", () => {
  it("keeps Reintersect out of editors created after the seal", () => {
    mocks.setPinned.mockImplementation((pinned: MentionPinnedItems) => {
      setContext(mocks.pinnedKey, pinned);
    });

    const captured: { contexts?: Record<"before" | "provided" | "sealed", Map<unknown, unknown>> } =
      {};
    const harness = mount(ReintersectMentionSealHarness, {
      target: document.body,
      props: { onCaptured: (contexts) => (captured.contexts = contexts) },
    });
    onTestFinished(() => unmount(harness));
    flushSync();

    if (!captured.contexts) throw new Error("Missing captured contexts");

    const { before, provided, sealed } = captured.contexts;

    expect(getMentionPinnedItems(before)).toBeUndefined();
    expect(getMentionPinnedItems(provided)?.items.map((item) => item.id)).toEqual([
      REINTERSECT_MENTION_ID,
    ]);
    expect(getMentionPinnedItems(sealed)?.items).toEqual([]);
    expect(getMentionPinnedItems(sealed)?.onInserted).toBeUndefined();
  });
});
