import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { assert } from "vitest";
import { conversationMessagePage } from "./conversationMessagePages";

const ids = ["one", "two", "three", "four", "five"];

const read = (position: Parameters<typeof conversationMessagePage>[0]["position"]) =>
  conversationMessagePage({ conversationId: "conversation", ids, position, limit: 2 });

describe("conversation message positions", () => {
  it.effect("walks the whole conversation in both directions without duplicates or gaps", () =>
    Effect.gen(function* () {
      const first = yield* read({ kind: "start" });
      expect(ids.slice(first.start, first.end)).toEqual(["one", "two"]);
      expect(first.previous).toBeNull();
      expect(first.next).toEqual({ kind: "after", messageId: "two" });
      assert(first.next);
      const second = yield* read(first.next);
      expect(ids.slice(second.start, second.end)).toEqual(["three", "four"]);
      assert(second.next);
      const last = yield* read(second.next);
      expect(ids.slice(last.start, last.end)).toEqual(["five"]);
      expect(last.next).toBeNull();
      assert(last.previous);
      const back = yield* read(last.previous);
      expect(ids.slice(back.start, back.end)).toEqual(["three", "four"]);
      assert(back.previous);
      const beginning = yield* read(back.previous);
      expect(ids.slice(beginning.start, beginning.end)).toEqual(["one", "two"]);
    }),
  );

  it.effect("returns usable positions even when explicitly reading past either end", () =>
    Effect.gen(function* () {
      const before = yield* read({ kind: "before", messageId: "one" });
      expect(before.start).toBe(before.end);
      expect(before.previous).toBeNull();
      assert(before.next);
      const next = yield* read(before.next);
      expect(ids.slice(next.start, next.end)).toEqual(["one", "two"]);
      const after = yield* read({ kind: "after", messageId: "five" });
      expect(after.start).toBe(after.end);
      expect(after.next).toBeNull();
      assert(after.previous);
      const previous = yield* read(after.previous);
      expect(ids.slice(previous.start, previous.end)).toEqual(["four", "five"]);
    }),
  );

  it.effect("returns no continuation for an empty conversation", () =>
    conversationMessagePage({ conversationId: "empty", ids: [], position: { kind: "start" } }).pipe(
      Effect.tap((page) =>
        Effect.sync(() => expect(page).toEqual({ start: 0, end: 0, previous: null, next: null })),
      ),
    ),
  );

  it.effect("centers on prefixed search IDs and rejects IDs outside the conversation", () =>
    Effect.gen(function* () {
      const around = yield* read({ kind: "around", messageId: "agent_three" });
      expect(ids.slice(around.start, around.end)).toEqual(["two", "three"]);
      const error = yield* read({ kind: "around", messageId: "elsewhere" }).pipe(Effect.flip);
      expect(error._tag).toBe("InvalidConversationMessageCursorError");
    }),
  );
});
