import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { AIHarnessAgentCreateSessionErrorCause } from "#errors/index";
import {
  ERROR_DETAIL_LINES,
  failureLogFields,
  REDACTED_ERROR_TEXT_CHARS,
  redactedCaptureError,
} from "#services/aiObservability/redactedError";

const TOKEN = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";

describe("redactedCaptureError", () => {
  it("keeps the tag and hides secrets in a bounded message", () => {
    const captured = redactedCaptureError(
      new Error(`push failed with ${TOKEN} ${"x".repeat(REDACTED_ERROR_TEXT_CHARS)}`),
    );

    expect(captured.tag).toBe("Error");
    expect(captured.message).not.toContain(TOKEN);
    expect(captured.message).toHaveLength(REDACTED_ERROR_TEXT_CHARS + 1);
  });
});

describe("failureLogFields", () => {
  it("adds the last redacted lines of the original error", () => {
    const stderr = Array.makeBy(ERROR_DETAIL_LINES + 5, (index) => `stderr ${index}`);
    const cause = new AIHarnessAgentCreateSessionErrorCause({
      message: "Failed to create session",
      originalError: Option.some(
        new Error(
          [
            "claude-code bridge exited before becoming ready. Exit code: 1.",
            "",
            "stderr:",
            ...stderr,
            `listen EADDRINUSE 0.0.0.0:3198 token=${TOKEN}`,
          ].join("\n"),
        ),
      ),
    });

    const fields = failureLogFields(cause);

    expect(fields.errorTag).toBe("AIHarnessAgentCreateSessionErrorCause");
    expect(fields.errorMessage).toBe("Failed to create session");
    expect(fields.errorDetail).toHaveLength(ERROR_DETAIL_LINES);
    expect(fields.errorDetail.at(-1)).toBe("listen EADDRINUSE 0.0.0.0:3198 token=[Redacted]");
  });

  it("has no detail for an error without an original error", () => {
    expect(failureLogFields(new Error("plain"))).toStrictEqual({
      errorTag: "Error",
      errorMessage: "plain",
      errorDetail: [],
    });
  });
});
