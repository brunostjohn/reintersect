/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { readActivityLocation } from "./activityLocation";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/activityLink"),
);

describe("readActivityLocation", () => {
  it("reads the web's Activity link parameters", () => {
    expect(
      readActivityLocation({
        filter: "unread",
        item: "item-1",
        subject: "conversation:post-1",
        from: "home_brief",
        focus: "s:dm:member-2:message-1:0001:message-1",
      }),
    ).toEqual({
      filter: "unread",
      item: "item-1",
      subject: "conversation:post-1",
      from: "home_brief",
      focus: {
        _tag: "stream",
        position: { streamKind: "dm", streamId: "member-2", key: "0001:message-1" },
        target: "message-1",
      },
    });
  });

  it("reads an occurrence focus", () => {
    expect(readActivityLocation({ focus: "o::status:change-1" }).focus).toEqual({
      _tag: "occurrence",
      occurrenceKey: "status:change-1",
    });
  });

  it("drops empty, repeated and unknown values", () => {
    expect(
      readActivityLocation({
        filter: "elsewhere",
        item: "",
        subject: ["a", "b"],
        from: "sidebar",
        focus: "s:elsewhere:x:y",
      }),
    ).toEqual({ filter: null, item: null, subject: null, from: null, focus: null });
    expect(readActivityLocation({})).toEqual({
      filter: null,
      item: null,
      subject: null,
      from: null,
      focus: null,
    });
  });
});
