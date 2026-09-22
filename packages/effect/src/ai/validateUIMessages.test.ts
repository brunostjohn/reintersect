import type { UIMessage } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { validateUIMessages, validationIssues } from "./validateUIMessages";

const SECRET_TEXT = "the quarterly revenue target is 4.2 million";

const EMPTY_PARTS_MESSAGE = { id: "assistant-1", role: "assistant", parts: [] };

const failureOf = (messages: unknown) => Effect.flip(validateUIMessages<UIMessage>({ messages }));

describe("validateUIMessages", () => {
  it.effect("rejects an assistant message whose parts are empty", () =>
    Effect.gen(function* () {
      const failure = yield* failureOf([EMPTY_PARTS_MESSAGE]);

      expect(failure.cause._tag).toBe("AIValidationErrorCause");
    }),
  );

  it.effect("summarizes the zod issue paths of the failing message", () =>
    Effect.gen(function* () {
      const summary = validationIssues(yield* failureOf([EMPTY_PARTS_MESSAGE]));

      expect(summary.issues.length).toBeGreaterThan(0);
      expect(summary.issues.join(" ")).toContain("parts");
    }),
  );

  it.effect("never carries the message body into the summary", () =>
    Effect.gen(function* () {
      const summary = validationIssues(
        yield* failureOf([
          { id: "assistant-1", role: "assistant", parts: [{ type: "text" }] },
          { id: "user-1", role: "user", parts: [{ type: "text", text: SECRET_TEXT }] },
        ]),
      );
      const serialized = JSON.stringify(summary);

      expect(serialized).not.toContain(SECRET_TEXT);
      expect(serialized).not.toContain("quarterly");
      expect(summary.issues.length).toBeLessThanOrEqual(5);
    }),
  );

  it.effect("reports nothing when the failure carries no issues", () =>
    Effect.gen(function* () {
      const summary = validationIssues(yield* failureOf(null));

      expect(summary.issues).toStrictEqual([]);
      expect(summary.field).toBeUndefined();
    }),
  );
});
