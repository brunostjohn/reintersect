import { describe, expect, it } from "vitest";
import { playgroundFailureOf } from "./playgroundFailures";

const envelope = (failure: unknown) => ({ _tag: "EffectQueryFailure", failure });

describe("playgroundFailureOf", () => {
  it("reads an unavailable dev install as an offline dev server", () => {
    const failure = envelope({ _tag: "IntegrationBlockInsertFailedError", reason: "unavailable" });

    expect(playgroundFailureOf(failure)).toEqual({ _tag: "Offline" });
  });

  it("keeps any other insert failure as a line", () => {
    const failure = envelope({ _tag: "IntegrationBlockInsertFailedError", reason: "failed" });

    expect(playgroundFailureOf(failure)._tag).toBe("Line");
  });

  it("joins the render issue path", () => {
    const failure = envelope({
      _tag: "IntegrationBlockRenderInvalidError",
      path: ["content", 2, "attrs"],
      message: "Unknown action",
    });

    expect(playgroundFailureOf(failure)).toEqual({
      _tag: "Render",
      issue: { path: "content.2.attrs", message: "Unknown action" },
    });
  });

  it("treats an unknown error as a line", () => {
    expect(playgroundFailureOf(new Error("boom"))._tag).toBe("Line");
  });
});
