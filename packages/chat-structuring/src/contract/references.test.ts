import { describe, expect, it } from "vitest";
import { modelText, sortByCreatedAt } from "./modelText.ts";
import { referenceKind } from "./references.ts";

describe("referenceKind", () => {
  it.each([
    ["github:pr:2084", "anchor"],
    ["github:issue:77", "anchor"],
    ["linear:REI-412", "anchor"],
    ["url:https://example.com/booking/4417", "anchor"],
    ["url:https://example.com/search?q=invites", "anchor"],
    ["url:https://example.com", "weak"],
    ["url:https://example.com/", "weak"],
    ["reintersect:conversation:c_8f2", "related"],
    ["url:https://app.reintersect.com/circles/launch/c_8f2", "related"],
    ["github:repo:reintersect", "weak"],
    ["figma:file:abc", "weak"],
  ])("%s is %s", (key, kind) => {
    expect(referenceKind(key)).toBe(kind);
  });
});

describe("modelText", () => {
  it("keeps short text and adds doc cards", () => {
    expect(
      modelText({
        text: "spec attached",
        attachments: [
          { kind: "doc", name: "spec.md", caption: "Invite limits v2" },
          { kind: "image", name: "mock.png" },
        ],
      }),
    ).toBe("spec attached\n[doc: spec.md] Invite limits v2");
  });

  it("cuts a long paste to its head", () => {
    const text = modelText({ text: "x".repeat(5000), attachments: [] });

    expect(text).toHaveLength(601);
    expect(text.endsWith("…")).toBe(true);
  });
});

describe("sortByCreatedAt", () => {
  it("orders a late mirror by when it was written, not when it arrived", () => {
    const arrived = [
      { id: "a", createdAt: "2026-10-05T09:00:05.000Z" },
      { id: "mirror", createdAt: "2026-10-05T09:00:01.000Z" },
    ];

    expect(sortByCreatedAt(arrived).map(({ id }) => id)).toEqual(["mirror", "a"]);
  });
});
