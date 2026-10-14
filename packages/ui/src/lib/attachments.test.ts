import type { Attachment } from "svelte/attachments";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startShimmerSweep, syncShimmerPhase } from "./attachments";

const makeNode = () => {
  const properties = new Map<string, string>();

  return {
    properties,
    style: {
      setProperty: vi.fn((name: string, value: string) => properties.set(name, value)),
      removeProperty: vi.fn((name: string) => properties.delete(name)),
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
};

type FakeNode = ReturnType<typeof makeNode>;

const attach = (attachment: Attachment<HTMLElement>, node: FakeNode) =>
  attachment(node as unknown as HTMLElement);

const delayOf = (node: FakeNode) => node.properties.get("--shimmer-delay");

const startEvent = (node: FakeNode, target: unknown, animationName: string) => {
  const [, onAnimationStart] = node.addEventListener.mock.calls[0];
  onAnimationStart({ target, animationName });
};

const atTimeline = (ms: number) => {
  vi.spyOn(performance, "now").mockReturnValue(ms);
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("syncShimmerPhase", () => {
  it("offsets the shimmer so every element shares the document timeline's phase", () => {
    atTimeline(5300);
    const node = makeNode();

    attach(syncShimmerPhase, node);

    expect(delayOf(node)).toBe("-1300ms");
  });

  it("realigns when its own shimmer starts again", () => {
    atTimeline(5300);
    const node = makeNode();
    attach(syncShimmerPhase, node);

    atTimeline(8450);
    startEvent(node, node, "tw-shimmer-slide");

    expect(delayOf(node)).toBe("-450ms");
  });

  it("ignores animations on descendants and animations that are not the shimmer", () => {
    atTimeline(5300);
    const node = makeNode();
    attach(syncShimmerPhase, node);

    atTimeline(8450);
    startEvent(node, {}, "tw-shimmer");
    startEvent(node, node, "pop-in");

    expect(delayOf(node)).toBe("-1300ms");
  });

  it("removes its listener and its offset on teardown", () => {
    const node = makeNode();

    attach(syncShimmerPhase, node)?.();

    expect(node.removeEventListener).toHaveBeenCalledWith("animationstart", expect.any(Function));
    expect(delayOf(node)).toBeUndefined();
  });
});

describe("startShimmerSweep", () => {
  it("starts the sweep with the highlight at the element's left edge", () => {
    const node = makeNode();

    attach(startShimmerSweep, node);

    expect(delayOf(node)).toBe("-1000ms");
  });
});
