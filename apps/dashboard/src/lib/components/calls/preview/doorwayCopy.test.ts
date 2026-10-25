import { describe, expect, it } from "vitest";
import { hardwareHint, presenceLine } from "./doorwayCopy";

const people = [{ name: "Grace Hopper" }, { name: "Alan Turing" }, { name: "Ada Lovelace" }];

describe("presenceLine", () => {
  it("names who is in by first name and counts the rest", () => {
    expect(presenceLine([], 0)).toBe("Nobody's in yet");
    expect(presenceLine(people.slice(0, 1), 1)).toBe("Grace is in");
    expect(presenceLine(people.slice(0, 2), 2)).toBe("Grace and Alan are in");
    expect(presenceLine(people, 2 + 1)).toBe("Grace and 2 others are in");
    expect(presenceLine(people, 2)).toBe("Grace and Alan are in");
    expect(presenceLine([], 3)).toBe("3 people are in");
  });

  it("names a room device as the room it hears", () => {
    expect(presenceLine([{ name: "Sam Hale", room: true }], 1)).toBe("Sam's room is in");
    expect(presenceLine([{ name: "Sam Hale", room: true }, { name: "Karen Doyle" }], 2)).toBe(
      "Sam's room and Karen are in",
    );
  });
});

describe("hardwareHint", () => {
  it("explains a denied permission before a missing device", () => {
    expect(hardwareHint(true, 0)).toMatch(/^Allow camera/u);
    expect(hardwareHint(false, 0)).toMatch(/^No camera/u);
    expect(hardwareHint(false, 2)).toBeNull();
  });
});
