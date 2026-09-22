import type { UIMessage } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { ValidUIMessage } from "#schema/uiMessage";
import { validateUIMessages, validationIssues } from "./validateUIMessages";

const SECRET_TEXT = "the quarterly revenue target is 4.2 million";

const EMPTY_PARTS_MESSAGE = { id: "assistant-1", role: "assistant", parts: [] };

const failureOf = (messages: unknown) => Effect.flip(validateUIMessages<UIMessage>({ messages }));

describe("validateUIMessages", () => {
  it.effect("keeps the schema's decode and encode boundaries strict", () =>
    Effect.gen(function* () {
      const schema = ValidUIMessage<UIMessage>();
      const decodeFailure = yield* Effect.flip(Schema.decodeUnknown(schema)(EMPTY_PARTS_MESSAGE));
      const encodeFailure = yield* Effect.flip(Schema.encodeUnknown(schema)(EMPTY_PARTS_MESSAGE));

      expect(decodeFailure._tag).toBe("ParseError");
      expect(encodeFailure._tag).toBe("ParseError");

      const message: UIMessage = {
        id: "assistant-1",
        role: "assistant",
        parts: [{ type: "text", text: "Hello" }],
      };

      expect(yield* Schema.decodeUnknown(schema)(message)).toStrictEqual(message);
      expect(yield* Schema.encode(schema)(message)).toStrictEqual(message);
    }),
  );

  it.effect("rejects an assistant message whose parts are empty", () =>
    Effect.gen(function* () {
      const failure = yield* failureOf([EMPTY_PARTS_MESSAGE]);

      expect(failure.cause._tag).toBe("AIValidationErrorCause");
    }),
  );

  it.effect("summarizes the issue path of the empty message without its metadata", () =>
    Effect.gen(function* () {
      const summary = validationIssues(
        yield* failureOf([
          { id: "user-1", role: "user", parts: [{ type: "text", text: SECRET_TEXT }] },
          { ...EMPTY_PARTS_MESSAGE, metadata: { privateText: SECRET_TEXT } },
        ]),
      );

      expect(summary.issues).toStrictEqual(["invalid: 1.parts"]);
      expect(JSON.stringify(summary)).not.toContain(SECRET_TEXT);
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
