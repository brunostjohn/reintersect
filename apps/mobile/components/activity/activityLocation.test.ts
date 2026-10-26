/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { readActivityLocation } from "./activityLocation";

describe("readActivityLocation", () => {
  it("reads the web's Activity link parameters", () => {
    expect(
      readActivityLocation({
        filter: "unread",
        item: "item-1",
        subject: "conversation:post-1",
        from: "home_brief",
      }),
    ).toEqual({
      filter: "unread",
      item: "item-1",
      subject: "conversation:post-1",
      from: "home_brief",
    });
  });

  it("drops empty, repeated and unknown values", () => {
    expect(
      readActivityLocation({ filter: "elsewhere", item: "", subject: ["a", "b"], from: "sidebar" }),
    ).toEqual({ filter: null, item: null, subject: null, from: null });
    expect(readActivityLocation({})).toEqual({
      filter: null,
      item: null,
      subject: null,
      from: null,
    });
  });
});
