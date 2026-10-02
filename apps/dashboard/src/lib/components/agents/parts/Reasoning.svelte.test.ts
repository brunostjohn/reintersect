import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { ReasoningPart } from "./reasoningActivity";
import type { ReasoningRunItem } from "./reasoningGroups";
import { transcriptItemId } from "@reintersect/database/agentTranscript";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import { retainPart } from "./itemDetail";
import ReasoningDetailHarness from "./ReasoningDetailHarness.test.svelte";
import { reasoningFixture, reasoningPreviewFixture } from "./reasoningFixtures";

const SESSION = { memberId: "member-1", orgId: "organization-1", userId: "user-1" };
const CONVERSATION_ID = "chat-1";
const MESSAGE_ID = "message-1";
const COMPLETE = { type: "complete" };
const UNKNOWN = { type: "unknown" };
const ERRORED = { type: "error", error: { type: "app", message: "The sync connection dropped" } };

const PROSE = "Only one of the three backgrounds is mine to set. The card owns the rest.";
const FOLLOW_UP = "The overlay inherits the card surface too.";

interface DetailArgs {
  itemId: string;
}

interface SettleOptions {
  partIndex: number;
  details: unknown;
  part?: TranscriptPart;
}

class FakeView {
  current = $state.raw<unknown>(undefined);
  details = $state.raw<unknown>(UNKNOWN);
  destroy = vi.fn();
  updateTTL = vi.fn();
}

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const createZero = () => {
  const views = new Map<string, FakeView>();

  const viewOf = (itemId: string) => {
    const known = views.get(itemId);

    if (known) return known;

    const view = new FakeView();

    views.set(itemId, view);
    return view;
  };

  const materialize = vi.fn(
    (_query: unknown, _refetch: unknown, _options: unknown, args: DetailArgs) =>
      viewOf(args.itemId),
  );
  const preload = vi.fn((_request: unknown, _options: unknown) => ({
    cleanup: vi.fn(),
    complete: new Promise<void>(() => undefined),
  }));

  const settle = ({ partIndex, details, part }: SettleOptions) => {
    const itemId = transcriptItemId(MESSAGE_ID, partIndex);
    const view = viewOf(itemId);

    view.current =
      part === undefined ? undefined : { itemId, conversationId: CONVERSATION_ID, part };
    view.details = details;
    flushSync();
  };

  return {
    materialize,
    preload,
    land: (partIndex: number, part: TranscriptPart) =>
      settle({ partIndex, details: COMPLETE, part }),
    fail: (partIndex: number) => settle({ partIndex, details: ERRORED }),
    queried: () => materialize.mock.calls.map(([, , , { itemId }]) => itemId),
    context: new Map<unknown, unknown>([
      [
        ZERO_CONTEXT_KEY,
        {
          clientID: "test",
          context: SESSION,
          current: { preload },
          destroyView: vi.fn(),
          materialize,
        },
      ],
    ]),
  };
};

interface RenderOptions {
  variant: "run" | "group";
  parts: ReasoningRunItem["parts"];
  livePart?: (partIndex: number) => TranscriptPart | undefined;
  shimmer?: boolean;
  conversationId?: string;
}

const renderHarness = ({ livePart = () => undefined, ...props }: RenderOptions) => {
  const zero = createZero();
  const scope = { conversationId: CONVERSATION_ID, messageId: MESSAGE_ID, livePart };
  const { rerender } = render(ReasoningDetailHarness, {
    props: { scope, ...props },
    context: zero.context,
  });

  return { ...zero, rerender };
};

const watchExpandedValues = () => {
  const observer = new MutationObserver(() => undefined);

  observer.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-expanded"],
    attributeOldValue: true,
  });

  return () => {
    const previous = observer.takeRecords().map(({ oldValue }) => oldValue);

    observer.disconnect();
    return previous;
  };
};

const member = (part: ReasoningPart, partIndex: number) => ({ part, partIndex });

const listItems = () =>
  screen.queryAllByRole("listitem").map(({ textContent }) => textContent?.trim());

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Reasoning", () => {
  const prose = reasoningFixture({ text: PROSE, startedAt: 0, finishedAt: 24_000 });
  const followUp = reasoningFixture({ text: FOLLOW_UP, startedAt: 24_000, finishedAt: 30_000 });

  it("labels a persisted thought from its preview without asking for its body", () => {
    const zero = renderHarness({
      variant: "run",
      parts: [member(reasoningPreviewFixture(prose), 3)],
    });

    expect(screen.getByRole("button").textContent).toContain("Thought for 24s.");
    expect(document.body.textContent).not.toContain("backgrounds");
    expect(zero.materialize).not.toHaveBeenCalled();
  });

  it("holds the collapsed look while the body loads, then opens onto it", async () => {
    const zero = renderHarness({
      variant: "run",
      parts: [member(reasoningPreviewFixture(prose), 3)],
    });
    const trigger = screen.getByRole("button");

    await fireEvent.click(trigger);

    expect(zero.queried()).toEqual([transcriptItemId(MESSAGE_ID, 3)]);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-busy")).toBe("true");
    expect(document.body.textContent).not.toContain("backgrounds");

    zero.land(3, prose);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-busy")).toBeNull();
    expect(document.body.textContent).toContain("Only one of the three backgrounds is mine");
  });

  it("renders adjacent previews as one row and opens once every body lands", async () => {
    const zero = renderHarness({
      variant: "run",
      parts: [
        member(reasoningPreviewFixture(prose), 3),
        member(reasoningPreviewFixture(followUp), 4),
      ],
    });
    const trigger = screen.getByRole("button");

    expect(trigger.textContent).toContain("Thought for 30s.");

    await fireEvent.click(trigger);

    expect(zero.queried().toSorted()).toEqual([
      transcriptItemId(MESSAGE_ID, 3),
      transcriptItemId(MESSAGE_ID, 4),
    ]);

    zero.land(3, prose);

    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    zero.land(4, followUp);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.body.textContent).toContain("mine to set");
    expect(document.body.textContent).toContain("inherits the card surface");
  });

  it("keeps the row closed when its body fails to load", async () => {
    const zero = renderHarness({
      variant: "run",
      parts: [member(reasoningPreviewFixture(prose), 3)],
    });
    const trigger = screen.getByRole("button");

    await fireEvent.click(trigger);
    zero.fail(3);

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-busy")).toBeNull();
  });

  it("says when the body failed to load and asks again on Try again", async () => {
    const view = renderHarness({
      variant: "run",
      parts: [member(reasoningPreviewFixture(prose), 3)],
    });
    const trigger = screen.getByRole("button");

    expect(screen.getByRole("status").textContent?.trim()).toBe("");

    await fireEvent.click(trigger);
    view.fail(3);

    expect(screen.getByRole("status").textContent).toContain("Couldn't load the details.");

    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(view.materialize).toHaveBeenCalledTimes(2);

    view.land(3, prose);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("status").textContent?.trim()).toBe("");
  });

  it("never asks for the body of a thought that wrote nothing", () => {
    const zero = renderHarness({
      variant: "run",
      parts: [member(reasoningPreviewFixture(reasoningFixture({ text: "" })), 3)],
    });

    expect(screen.queryByRole("button")).toBeNull();
    expect(zero.materialize).not.toHaveBeenCalled();
  });

  it("opens a live part at once without querying or prefetching", async () => {
    const zero = renderHarness({
      variant: "run",
      parts: [member(prose, 5)],
      livePart: (partIndex) => (partIndex === 5 ? prose : undefined),
    });
    const trigger = screen.getByRole("button");

    await fireEvent.focusIn(trigger);
    await fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.body.textContent).toContain("mine to set");
    expect(zero.materialize).not.toHaveBeenCalled();
    expect(zero.preload).not.toHaveBeenCalled();
  });

  it("stays open without closing across the live to Zero handover", async () => {
    const live = $state<{ part: TranscriptPart | undefined }>({ part: prose });
    const view = renderHarness({
      variant: "run",
      parts: [member(prose, 11)],
      livePart: (partIndex) => (partIndex === 11 ? live.part : undefined),
    });
    const trigger = screen.getByRole("button");

    await fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    const expandedValues = watchExpandedValues();

    retainPart(transcriptItemId(MESSAGE_ID, 11), prose);
    live.part = undefined;
    await view.rerender({ parts: [member(reasoningPreviewFixture(prose), 11)] });

    expect(view.queried()).toEqual([transcriptItemId(MESSAGE_ID, 11)]);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(expandedValues()).not.toContain("true");
    expect(document.body.textContent).toContain("mine to set");
  });

  it("mounts a live peek open on its first render", () => {
    const streaming = reasoningFixture({ text: PROSE, state: "streaming", startedAt: 0 });
    const expandedValues = watchExpandedValues();

    renderHarness({
      variant: "run",
      parts: [member(streaming, 12)],
      livePart: (partIndex) => (partIndex === 12 ? streaming : undefined),
      shimmer: true,
    });

    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("true");
    expect(expandedValues()).not.toContain("false");
  });

  it("remounts a thought the reader opened already open once its body has synced", async () => {
    const view = renderHarness({
      variant: "run",
      parts: [member(reasoningPreviewFixture(prose), 13)],
      conversationId: "reasoning-remount",
    });

    await fireEvent.click(screen.getByRole("button"));
    view.land(13, prose);

    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("true");

    await view.rerender({ visible: false });

    const expandedValues = watchExpandedValues();

    await view.rerender({ visible: true });

    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("true");
    expect(expandedValues()).not.toContain("false");
  });

  it("cancels the open with a second click while the body loads", async () => {
    const view = renderHarness({
      variant: "run",
      parts: [member(reasoningPreviewFixture(prose), 3)],
    });
    const trigger = screen.getByRole("button");

    await fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-busy")).toBe("true");

    await fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-busy")).toBeNull();

    view.land(3, prose);

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes a failed thought on the next click and asks again on the one after", async () => {
    const view = renderHarness({
      variant: "run",
      parts: [member(reasoningPreviewFixture(prose), 3)],
    });
    const trigger = screen.getByRole("button");

    await fireEvent.click(trigger);
    view.fail(3);
    await fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(view.materialize).toHaveBeenCalledTimes(1);

    await fireEvent.click(trigger);

    expect(view.materialize).toHaveBeenCalledTimes(2);

    view.land(3, prose);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("warms the body once focus reaches the trigger", async () => {
    const zero = renderHarness({
      variant: "run",
      parts: [member(reasoningPreviewFixture(prose), 3)],
    });

    await fireEvent.focusIn(screen.getByRole("button"));

    expect(zero.preload).toHaveBeenCalledTimes(1);
    expect(zero.materialize).not.toHaveBeenCalled();
  });
});

describe("ReasoningGroupActivity", () => {
  const planning = reasoningFixture({ text: "**Planning**\n\nOne thought. Two thoughts." });
  const regrouping = reasoningFixture({ text: "**Regrouping**" });

  it("titles a persisted group from its previews without asking for bodies", () => {
    const zero = renderHarness({
      variant: "group",
      parts: [
        member(reasoningPreviewFixture(planning), 0),
        member(reasoningPreviewFixture(regrouping), 1),
      ],
    });

    expect(screen.getByRole("button").textContent).toContain("Regrouping.");
    expect(zero.materialize).not.toHaveBeenCalled();
  });

  it("fetches only the summaries that have a body, then lays out every line", async () => {
    const zero = renderHarness({
      variant: "group",
      parts: [
        member(reasoningPreviewFixture(planning), 0),
        member(reasoningPreviewFixture(regrouping), 1),
      ],
    });
    const trigger = screen.getByRole("button");

    await fireEvent.click(trigger);

    expect(zero.queried()).toEqual([transcriptItemId(MESSAGE_ID, 0)]);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(listItems()).toEqual([]);

    zero.land(0, planning);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(listItems()).toEqual(["Planning.", "One thought.", "Two thoughts.", "Regrouping."]);
  });

  it("cancels the open with a second click while a body loads", async () => {
    const view = renderHarness({
      variant: "group",
      parts: [member(reasoningPreviewFixture(planning), 0)],
    });
    const trigger = screen.getByRole("button");

    await fireEvent.click(trigger);
    await fireEvent.click(trigger);
    view.land(0, planning);

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(listItems()).toEqual([]);
  });

  it("opens headings-only previews straight away", async () => {
    const zero = renderHarness({
      variant: "group",
      parts: [member(reasoningPreviewFixture(regrouping), 0)],
    });
    const trigger = screen.getByRole("button");

    await fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(listItems()).toEqual(["Regrouping."]);
    expect(zero.materialize).not.toHaveBeenCalled();
  });
});
