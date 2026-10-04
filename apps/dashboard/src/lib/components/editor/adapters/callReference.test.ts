import { describe, expect, it, vi } from "vitest";
import { mirrorSummaryHref, useCallOrMirrorReference } from "./callReference";

interface FakeQuery {
  readonly name: string;
  readonly args: unknown;
}

interface FakeView {
  readonly current: unknown;
  readonly type: string;
}

const mocks = vi.hoisted(() => ({ views: new Map<string, FakeView>() }));

vi.mock("@reintersect/zero", () => {
  const named = (name: string) => (args: unknown) => ({ name, args });

  return {
    queries: {
      calls: {
        reference: named("calls.reference"),
        mirrorReference: named("calls.mirrorReference"),
      },
    },
  };
});

vi.mock("@reintersect/zero-svelte", () => ({
  useZeroQuery: (read: () => FakeQuery) => ({
    get current() {
      return mocks.views.get(read().name)?.current;
    },
    get details() {
      return { type: mocks.views.get(read().name)?.type ?? "unknown" };
    },
  }),
}));

const MIRROR_ROW = {
  id: "mirror-1",
  postId: "post-copy",
  title: "Pricing review",
  summary: { headline: "Ships Thursday" },
  team: { slug: "partners" },
};

describe("useCallOrMirrorReference", () => {
  it("prefers this workspace's call and falls back to its mirror", () => {
    mocks.views.set("calls.reference", { current: undefined, type: "complete" });
    mocks.views.set("calls.mirrorReference", { current: MIRROR_ROW, type: "complete" });

    const reference = useCallOrMirrorReference(() => "mirror-1");

    expect(reference.current).toEqual({ kind: "mirror", row: MIRROR_ROW });
    expect(reference.details).toEqual({ type: "complete" });
  });

  it("stays unknown until both reads settle and reports absence once they do", () => {
    mocks.views.set("calls.reference", { current: undefined, type: "complete" });
    mocks.views.set("calls.mirrorReference", { current: undefined, type: "unknown" });

    const reference = useCallOrMirrorReference(() => "call-1");

    expect(reference.current).toBeUndefined();
    expect(reference.details).toEqual({ type: "unknown" });

    mocks.views.set("calls.mirrorReference", { current: undefined, type: "complete" });

    expect(reference.details).toEqual({ type: "complete" });
  });
});

describe("mirrorSummaryHref", () => {
  it("opens the mirror's summary in this workspace's copy", () => {
    expect(
      mirrorSummaryHref(MIRROR_ROW as unknown as Parameters<typeof mirrorSummaryHref>[0]),
    ).toBe("/circles/partners/conversation/post-copy/call/mirror-1/summary?source=citation");
  });
});
