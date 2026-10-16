import { describe, expect, it } from "@effect/vitest";
import { isAppFailureAnswer, isAppPreviewTry } from "./answers";

const DOCUMENT = { type: "doc" as const, content: [] };

describe("isAppFailureAnswer", () => {
  it("treats a notice-only danger or warning answer as a failure", () => {
    expect(
      isAppFailureAnswer({ visibility: "private", notice: { tone: "danger", text: "Broke" } }),
    ).toBe(true);
    expect(
      isAppFailureAnswer({ visibility: "public", notice: { tone: "warning", text: "Careful" } }),
    ).toBe(true);
  });

  it("keeps answers with content, a block or a calm notice", () => {
    expect(
      isAppFailureAnswer({ visibility: "private", notice: { tone: "success", text: "Done" } }),
    ).toBe(false);
    expect(
      isAppFailureAnswer({
        visibility: "public",
        content: DOCUMENT,
        notice: { tone: "danger", text: "Partly" },
      } as never),
    ).toBe(false);
    expect(
      isAppFailureAnswer({
        visibility: "public",
        block: { type: "card", props: {} },
        notice: { tone: "danger", text: "Partly" },
      }),
    ).toBe(false);
  });
});

describe("isAppPreviewTry", () => {
  it("recognises an invocation placed nowhere as an agent's preview try", () => {
    expect(isAppPreviewTry({ teamId: null, partnerMemberId: null })).toBe(true);
    expect(isAppPreviewTry({ teamId: "circle-1", partnerMemberId: null })).toBe(false);
    expect(isAppPreviewTry({ teamId: null, partnerMemberId: "member-2" })).toBe(false);
  });
});
