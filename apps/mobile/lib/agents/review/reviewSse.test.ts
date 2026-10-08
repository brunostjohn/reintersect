/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { reviewEvents, splitSseFrames } from "./reviewSse";

it("splits complete frames, skips heartbeats and keeps the partial tail", () => {
  const { data, rest } = splitSseFrames(
    ':\n\ndata: {"_tag":"Watching","partial":false}\n\ndata: {"_tag":"Chan',
  );

  expect(data).toEqual(['{"_tag":"Watching","partial":false}']);
  expect(rest).toBe('data: {"_tag":"Chan');
});

it("decodes review events and drops anything unknown", () => {
  const { data } = splitSseFrames(
    [
      'data: {"_tag":"Changed","paths":["a.ts"],"total":1,"git":false}',
      'data: {"_tag":"Unavailable","reason":"busy"}',
      'data: {"_tag":"Nope"}',
      "data: not json",
      "",
    ].join("\n\n"),
  );

  expect(reviewEvents(data)).toEqual([
    { _tag: "Changed", paths: ["a.ts"], total: 1, git: false },
    { _tag: "Unavailable", reason: "busy" },
  ]);
});
