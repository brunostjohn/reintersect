/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import {
  markSeenStreams,
  streamWatermarks,
  unseenComplete,
  unseenTargetIds,
  unseenTotal,
  visitCount,
} from "./appLogVisit";

const JOINED_AT = 1000;

interface StreamOptions {
  readonly id: string;
  readonly createdAt?: number;
  readonly revoked?: boolean;
  readonly subscribed?: boolean;
  readonly lastSeenAt?: number | null;
}

const stream = ({
  id,
  createdAt = 500,
  revoked = false,
  subscribed,
  lastSeenAt,
}: StreamOptions) => ({
  id,
  createdAt,
  revokedAt: revoked ? 2000 : null,
  subscriptions:
    subscribed === undefined ? undefined : { subscribed, lastSeenAt: lastSeenAt ?? null },
});

const STREAMS = [
  stream({ id: "github", subscribed: true, lastSeenAt: 3000 }),
  stream({ id: "deploys", createdAt: 1500 }),
  stream({ id: "linear", subscribed: false }),
  stream({ id: "old", revoked: true }),
];

const COUNTS = new Map([
  ["github", { count: 4, complete: true }],
  ["deploys", { count: 0, complete: true }],
  ["linear", { count: 2, complete: true }],
]);

describe("streamWatermarks", () => {
  it("starts from the last visit, or from joining or the stream's first day", () => {
    const watermarks = streamWatermarks({ streams: STREAMS, membershipCreatedAt: JOINED_AT });

    expect(watermarks.get("github")).toBe(3000);
    expect(watermarks.get("deploys")).toBe(1500);
    expect(watermarks.get("linear")).toBe(JOINED_AT);
  });
});

describe("unseenTargetIds", () => {
  it("counts subscribed streams that still exist", () => {
    expect(unseenTargetIds({ streams: STREAMS, selectedStreamId: null })).toStrictEqual([
      "github",
      "deploys",
    ]);
  });

  it("also counts the one unsubscribed stream the reader filtered to", () => {
    expect(unseenTargetIds({ streams: STREAMS, selectedStreamId: "linear" })).toStrictEqual([
      "github",
      "deploys",
      "linear",
    ]);
  });
});

describe("marking seen", () => {
  const targets = ["github", "deploys", "linear"];

  it("waits for every count before the visit counts as complete", () => {
    expect(unseenComplete({ targets, counts: COUNTS })).toBe(true);
    expect(unseenComplete({ targets: [...targets, "ci"], counts: COUNTS })).toBe(false);
  });

  it("marks only streams with something new, inside the chosen filter", () => {
    expect(markSeenStreams({ targets, counts: COUNTS, chosen: null, max: 50 })).toStrictEqual([
      "github",
      "linear",
    ]);
    expect(markSeenStreams({ targets, counts: COUNTS, chosen: ["linear"], max: 50 })).toStrictEqual(
      ["linear"],
    );
    expect(markSeenStreams({ targets, counts: COUNTS, chosen: null, max: 1 })).toStrictEqual([
      "github",
    ]);
  });

  it("totals what was new across the streams", () => {
    expect(unseenTotal(targets, COUNTS)).toBe(6);
  });
});

describe("visitCount", () => {
  const baseline = new Map([["github", 4]]);
  const seen = new Map([["github", { count: 0, complete: true }]]);

  it("keeps the count from when the reader arrived until they filter to that stream", () => {
    expect(visitCount({ id: "github", visited: new Set(), baseline, counts: seen })).toBe(4);
    expect(visitCount({ id: "github", visited: new Set(["github"]), baseline, counts: seen })).toBe(
      0,
    );
    expect(visitCount({ id: "ci", visited: new Set(), baseline: null, counts: seen })).toBe(0);
  });
});
