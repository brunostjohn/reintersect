// @vitest-environment jsdom

import type { CallRecapAnchor } from "@reintersect/effect/schema/externalReferences";
import type { AnchoredCall } from "./useCallReferenceAnchor.svelte.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCallReferenceAnchor } from "./useCallReferenceAnchor.svelte.ts";

const { readQuery } = vi.hoisted(() => ({
  readQuery: vi.fn<(getQuery: () => unknown) => { current: unknown }>(),
}));

vi.mock("@reintersect/zero-svelte", () => ({ useZeroQuery: readQuery }));

const ENDED: AnchoredCall = {
  id: "call_1",
  teamId: "team_1",
  status: "ended",
  transcriptVersion: 1,
};

const lineFor = (call: AnchoredCall, anchor: CallRecapAnchor | undefined) => {
  readQuery.mockImplementation((getQuery) => ({
    current: getQuery() === undefined ? undefined : { startMs: 872_000 },
  }));

  return useCallReferenceAnchor(() => ({ call, anchor })).line;
};

afterEach(() => {
  readQuery.mockReset();
});

describe("useCallReferenceAnchor", () => {
  it("says where in the recap an anchored reference lands", () => {
    expect(lineFor(ENDED, { kind: "segment", seq: 12 })).toBe("At 14:32 in the transcript");
    expect(lineFor(ENDED, { kind: "message", messageId: "m1" })).toBe("A message in the call chat");
    expect(lineFor(ENDED, { kind: "summary", target: { _tag: "item", topic: 0, item: 1 } })).toBe(
      "In the call summary",
    );
  });

  it("draws no line for the whole recap or a call that has not ended", () => {
    expect(lineFor(ENDED, undefined)).toBeUndefined();
    expect(
      lineFor({ ...ENDED, status: "live" }, { kind: "summary", target: { _tag: "overview" } }),
    ).toBeUndefined();
  });
});
