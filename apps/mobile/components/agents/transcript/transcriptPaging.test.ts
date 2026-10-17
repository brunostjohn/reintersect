/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { canLoadOlder, transcriptEndProven } from "./transcriptPaging";

describe("canLoadOlder", () => {
  it("asks for the previous page only while one exists and none is loading", () => {
    expect(canLoadOlder({ hasOlder: true, olderPending: false })).toBe(true);
    expect(canLoadOlder({ hasOlder: true, olderPending: true })).toBe(false);
    expect(canLoadOlder({ hasOlder: false, olderPending: false })).toBe(false);
  });
});

describe("transcriptEndProven", () => {
  it("holds stick until the window reaches the latest events", () => {
    expect(transcriptEndProven({ gapAfterEventId: undefined, newerPending: false })).toBe(true);
    expect(transcriptEndProven({ gapAfterEventId: "event-9", newerPending: false })).toBe(false);
    expect(transcriptEndProven({ gapAfterEventId: undefined, newerPending: true })).toBe(false);
  });
});
