/// <reference types="jest" />

import { streamsReadyToMarkSeen } from "./appStreamVisit";

const counts = {
  one: { count: 2, complete: true },
  two: { count: 3, complete: true },
};

describe("app stream visit", () => {
  it("marks only the selected stream after visible activity has loaded", () => {
    expect(
      streamsReadyToMarkSeen({
        ids: ["one", "two"],
        counts,
        selectedId: "one",
        throughActivityAt: 20,
        maxStreams: 50,
      }),
    ).toEqual(["one"]);
  });

  it("marks all subscribed streams in the unfiltered reader", () => {
    expect(
      streamsReadyToMarkSeen({
        ids: ["one", "two"],
        counts,
        selectedId: null,
        throughActivityAt: 20,
        maxStreams: 50,
      }),
    ).toEqual(["one", "two"]);
  });

  it("keeps unread state until there is a visible activity watermark and complete counts", () => {
    expect(
      streamsReadyToMarkSeen({
        ids: ["one", "two"],
        counts,
        selectedId: null,
        throughActivityAt: null,
        maxStreams: 50,
      }),
    ).toEqual([]);
    expect(
      streamsReadyToMarkSeen({
        ids: ["one", "two"],
        counts: { one: counts.one },
        selectedId: null,
        throughActivityAt: 20,
        maxStreams: 50,
      }),
    ).toEqual([]);
  });
});
