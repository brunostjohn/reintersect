// @vitest-environment jsdom

import type { CallRecapAnchor } from "@reintersect/effect/schema/externalReferences";
import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type {
  ReintersectCallData,
  ReintersectCallMomentArgs,
  ReintersectCallMomentData,
} from "./types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import { useCallReferenceAnchor } from "./useCallReferenceAnchor.svelte.ts";

const { readMoment } = vi.hoisted(() => ({
  readMoment:
    vi.fn<
      (
        args: () => ReintersectCallMomentArgs | undefined,
      ) => ReactiveQuery<ReintersectCallMomentData>
    >(),
}));

vi.mock("./dataAdapter", () => ({
  useReferenceDataAdapter: () => ({ useReintersectCallMoment: readMoment }),
}));

const ENDED: ReintersectCallData = {
  id: "call_1",
  postId: "post_1",
  teamId: "team_1",
  status: "ended",
  title: "Pricing review",
  postTitle: null,
  startedAt: 1_790_000_000_000,
  scheduledFor: null,
  durationSeconds: 1800,
  summary: null,
  liveHeadline: null,
  recapTranscriptVersion: 1,
  href: undefined,
  circle: undefined,
};

const lineFor = (call: ReintersectCallData, anchor: CallRecapAnchor | undefined) => {
  readMoment.mockImplementation((args) =>
    settledQuery(args() === undefined ? undefined : { startMs: 872_000 }),
  );

  return useCallReferenceAnchor(() => ({ call, anchor })).line;
};

afterEach(() => {
  readMoment.mockReset();
});

describe("useCallReferenceAnchor", () => {
  it("says where in the recap an anchored reference lands", () => {
    expect(lineFor(ENDED, { kind: "segment", seq: 12 })).toBe("At 14:32 in the transcript");
    expect(lineFor(ENDED, { kind: "message", messageId: "m1" })).toBe("A message in the call chat");
    expect(lineFor(ENDED, { kind: "summary", target: { _tag: "item", topic: 0, item: 1 } })).toBe(
      "In the call summary",
    );
  });

  it("reads the moment at the recap's transcript version", () => {
    lineFor({ ...ENDED, recapTranscriptVersion: 3 }, { kind: "segment", seq: 12 });

    const [args] = readMoment.mock.calls[0] ?? [];

    expect(args?.()).toEqual({ callId: "call_1", teamId: "team_1", transcriptVersion: 3, seq: 12 });
  });

  it("draws no line for the whole recap or a call that has not ended", () => {
    expect(lineFor(ENDED, undefined)).toBeUndefined();
    expect(
      lineFor({ ...ENDED, status: "live" }, { kind: "summary", target: { _tag: "overview" } }),
    ).toBeUndefined();
  });
});
