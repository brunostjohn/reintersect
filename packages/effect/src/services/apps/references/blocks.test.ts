import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { INTEGRATION_REFERENCE_BLOCK_TEXT_MAX_LENGTH, staticReferenceBlock } from "./blocks";

const tree = (content: ReadonlyArray<Record<string, unknown>>) => ({
  type: "uiBlock" as const,
  attrs: { catalog: 1, summary: "Production deploy" },
  content,
});

describe("staticReferenceBlock", () => {
  it("keeps a read-only tree and caps its text", () => {
    const block = tree([{ type: "uiText", content: [{ type: "text", text: "Ready" }] }]);
    const text = "x".repeat(INTEGRATION_REFERENCE_BLOCK_TEXT_MAX_LENGTH + 10);

    expect(staticReferenceBlock({ block, text, actionRefs: [] })).toStrictEqual(
      Option.some({ block, blockText: "x".repeat(INTEGRATION_REFERENCE_BLOCK_TEXT_MAX_LENGTH) }),
    );
  });

  it("leaves out a tree with actions, since a shared reference has nowhere to dispatch them", () => {
    const block = tree([
      { type: "uiActions", content: [{ type: "uiButton", attrs: { action: { ref: "a0" } } }] },
    ]);

    expect(staticReferenceBlock({ block, text: "Promote", actionRefs: ["a0"] })).toStrictEqual(
      Option.none(),
    );
  });

  it("leaves out a tree that restricts any subtree to an audience", () => {
    const block = tree([
      { type: "uiSection", content: [{ type: "uiText", attrs: { audience: "admins" } }] },
    ]);

    expect(staticReferenceBlock({ block, text: "Secret", actionRefs: [] })).toStrictEqual(
      Option.none(),
    );
  });
});
