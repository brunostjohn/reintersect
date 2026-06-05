import { describe, expect, it } from "@effect/vitest";
import {
  buildEventProperties,
  buildProperties,
  isEmpty,
  isPresent,
  pickProperties,
  pickUnsetProperties,
} from "@/services/marketing/properties";

describe("isEmpty / isPresent", () => {
  it("treats undefined, null and empty string as empty", () => {
    expect(isEmpty(undefined)).toBe(true);
    expect(isEmpty(null)).toBe(true);
    expect(isEmpty("")).toBe(true);
  });

  it("treats other values (including 0 and false) as present", () => {
    expect(isEmpty("x")).toBe(false);
    expect(isEmpty(0)).toBe(false);
    expect(isEmpty(false)).toBe(false);
    expect(isPresent(0)).toBe(true);
    expect(isPresent(false)).toBe(true);
    expect(isPresent(undefined)).toBe(false);
  });
});

describe("buildProperties", () => {
  it("drops only undefined by default, keeping null and empty string", () => {
    expect(buildProperties({ a: undefined, b: null, c: "", d: "x", e: 0, f: false })).toEqual({
      b: null,
      c: "",
      d: "x",
      e: 0,
      f: false,
    });
  });

  it("drops undefined, null and empty string when dropEmpty is set", () => {
    expect(
      buildProperties({ a: undefined, b: null, c: "", d: "x", e: 0 }, { dropEmpty: true }),
    ).toEqual({ d: "x", e: 0 });
  });
});

describe("pickProperties", () => {
  it("picks only the listed keys and drops undefined values", () => {
    const source = { a: 1, b: undefined, c: null, d: "x", extra: "ignored" };
    expect(pickProperties(source, ["a", "b", "c"])).toEqual({ a: 1, c: null });
  });
});

describe("pickUnsetProperties", () => {
  it("writes a key when the existing value is empty", () => {
    expect(pickUnsetProperties({ x: "new" }, ["x"], { x: "" })).toEqual({
      properties: { x: "new" },
      written: ["x"],
    });
  });

  it("writes a key when there is no existing contact", () => {
    expect(pickUnsetProperties({ x: "new" }, ["x"], undefined)).toEqual({
      properties: { x: "new" },
      written: ["x"],
    });
  });

  it("skips a key whose existing value is present", () => {
    expect(pickUnsetProperties({ x: "new" }, ["x"], { x: "old" })).toEqual({
      properties: {},
      written: [],
    });
  });

  it("skips a key whose candidate value is undefined", () => {
    expect(pickUnsetProperties({ x: undefined }, ["x"], {})).toEqual({
      properties: {},
      written: [],
    });
  });
});

describe("buildEventProperties", () => {
  it("serialises Date values to ISO-8601", () => {
    expect(buildEventProperties({ trialEnd: new Date("2026-06-08T00:00:00.000Z") })).toEqual({
      trialEnd: "2026-06-08T00:00:00.000Z",
    });
  });

  it("omits requested keys and undefined values", () => {
    expect(
      buildEventProperties(
        { user: { id: "u" }, userId: "u", plan: "pro", missing: undefined },
        { omit: ["user", "userId"] },
      ),
    ).toEqual({ plan: "pro" });
  });

  it("drops non-scalar values", () => {
    expect(buildEventProperties({ nested: { a: 1 }, list: [1, 2], keep: "x", n: 5 })).toEqual({
      keep: "x",
      n: 5,
    });
  });
});
