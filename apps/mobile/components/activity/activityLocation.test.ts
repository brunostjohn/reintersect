/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { readActivityLocation } from "./activityLocation";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/activity"),
);

describe("readActivityLocation", () => {
  it("reads the web's Activity link parameters", () => {
    expect(
      readActivityLocation({
        tab: "worthKnowing",
        item: "item-1",
        subject: "conversation:post-1",
        from: "home_brief",
      }),
    ).toEqual({
      tab: "worthKnowing",
      item: "item-1",
      subject: "conversation:post-1",
      from: "home_brief",
    });
  });

  it("drops empty, repeated and unknown values", () => {
    expect(
      readActivityLocation({ tab: "elsewhere", item: "", subject: ["a", "b"], from: "sidebar" }),
    ).toEqual({ tab: null, item: null, subject: null, from: null });
    expect(readActivityLocation({})).toEqual({ tab: null, item: null, subject: null, from: null });
  });
});
