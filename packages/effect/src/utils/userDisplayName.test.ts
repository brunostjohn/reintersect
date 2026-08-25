import { describe, expect, it } from "vitest";
import { profileName, UNKNOWN_MEMBER_NAME, userDisplayName } from "./userDisplayName";

describe("profileName", () => {
  it("joins trimmed profile names", () => {
    expect(profileName({ firstName: "  Austin ", lastName: " Powers  " })).toBe("Austin Powers");
  });

  it("uses available profile names or a caller-provided fallback", () => {
    expect(profileName({ firstName: "Fabia", lastName: null })).toBe("Fabia");
    expect(profileName({ firstName: null, lastName: "Becaus" })).toBe("Becaus");
    expect(profileName({ firstName: " ", lastName: null }, "Former member")).toBe("Former member");
  });

  it("handles missing sources", () => {
    expect(profileName()).toBe("");
    expect(profileName(undefined, "Former member")).toBe("Former member");
    expect(profileName(null, "Former member")).toBe("Former member");
  });
});

describe("userDisplayName", () => {
  it("prefers a non-empty canonical name", () => {
    expect(
      userDisplayName({ name: "  Ada Lovelace  ", firstName: "Ignored", lastName: "Name" }),
    ).toBe("Ada Lovelace");
  });

  it("joins profile names when the canonical name is blank", () => {
    expect(userDisplayName({ name: "", firstName: "  Austin ", lastName: " Powers  " })).toBe(
      "Austin Powers",
    );
  });

  it("uses whichever profile name is available", () => {
    expect(userDisplayName({ name: null, firstName: "Fabia", lastName: null })).toBe("Fabia");
    expect(userDisplayName({ name: undefined, firstName: null, lastName: "Becaus" })).toBe(
      "Becaus",
    );
  });

  it("uses the default or caller-provided fallback when every name is empty", () => {
    const unnamed = { name: "  ", firstName: null, lastName: "" };

    expect(userDisplayName(unnamed)).toBe(UNKNOWN_MEMBER_NAME);
    expect(userDisplayName(unnamed, "Former member")).toBe("Former member");
  });

  it("handles missing sources", () => {
    expect(userDisplayName()).toBe(UNKNOWN_MEMBER_NAME);
    expect(userDisplayName(undefined, "Former member")).toBe("Former member");
    expect(userDisplayName(null, "Former member")).toBe("Former member");
  });
});
