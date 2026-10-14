import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { documentNode, paragraphNode, textDocument } from "#isomorphic/contentBuilders.ts";
import { conversationTitleMarkdown, conversationTitlePlainText } from "./conversationTitle";

const EMPTY_TITLE = documentNode([paragraphNode()]);

describe("conversationTitlePlainText", () => {
  it.effect("prefers the written title over the machine title", () =>
    Effect.gen(function* () {
      const title = yield* conversationTitlePlainText({
        title: textDocument("Pricing page"),
        aiGeneratedTitle: "Pricing page launch plan",
      });

      expect(title).toBe("Pricing page");
    }),
  );

  it.effect("uses the machine title for a conversation derived from chat", () =>
    Effect.gen(function* () {
      const title = yield* conversationTitlePlainText({
        title: EMPTY_TITLE,
        aiGeneratedTitle: "Weekly planning call moved to Tuesday at 10am",
      });

      expect(title).toBe("Weekly planning call moved to Tuesday at 10am");
    }),
  );

  it.effect("is empty when the conversation has neither title", () =>
    Effect.gen(function* () {
      const title = yield* conversationTitlePlainText({
        title: EMPTY_TITLE,
        aiGeneratedTitle: null,
      });

      expect(title).toBe("");
    }),
  );
});

describe("conversationTitleMarkdown", () => {
  it.effect("prefers the written title over the machine title", () =>
    Effect.gen(function* () {
      const title = yield* conversationTitleMarkdown({
        title: textDocument("Pricing page"),
        aiGeneratedTitle: "Pricing page launch plan",
      });

      expect(title).toBe("Pricing page");
    }),
  );

  it.effect("uses the machine title for a conversation derived from chat", () =>
    Effect.gen(function* () {
      const title = yield* conversationTitleMarkdown({
        title: EMPTY_TITLE,
        aiGeneratedTitle: "Weekly planning call moved to Tuesday at 10am",
      });

      expect(title).toBe("Weekly planning call moved to Tuesday at 10am");
    }),
  );
});
