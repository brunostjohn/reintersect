import type { UIMessage } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { SYSTEM_METADATA_CLOSE_TAG, SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import { Effect, Ref, Schema } from "effect";
import {
  ConversationTitleRejected,
  FALLBACK_TITLE_MAX_LENGTH,
  fallbackTitle,
  firstMessageText,
  generateValidatedTitle,
  needsGeneratedTitle,
  normalizeGeneratedTitle,
  PLACEHOLDER_TITLE,
} from "./conversationTitle";

const HAIKU_REPLY = `I don't have access to your previous conversations or any context about what Fabia said.

To help you evaluate whether Fabia's position is incorrect, I'd need you to:

1. **Share what Fabia claimed** - What specific statement are you questioning?`;

const userMessage = (parts: UIMessage["parts"]): UIMessage => ({
  id: "user-1",
  role: "user",
  parts,
});

class ProviderDown extends Schema.TaggedError<ProviderDown>()("ProviderDown", {}) {}

describe("firstMessageText", () => {
  it("joins the text parts of the first message and strips the sender block", () => {
    const messages = [
      userMessage([
        {
          type: "text",
          text: `${SYSTEM_METADATA_OPEN_TAG}\nsender: Bruno\n${SYSTEM_METADATA_CLOSE_TAG}\n\nfix the `,
        },
        { type: "text", text: "sorting" },
      ]),
      userMessage([{ type: "text", text: "second message" }]),
    ];

    expect(firstMessageText(messages)).toBe("fix the sorting");
  });

  it("returns an empty string without messages or without text parts", () => {
    expect(firstMessageText([])).toBe("");
    expect(firstMessageText([userMessage([{ type: "step-start" }])])).toBe("");
  });
});

describe("normalizeGeneratedTitle", () => {
  it.effect("replaces a typographic dash the model wrote with a hyphen", () =>
    Effect.gen(function* () {
      expect(yield* normalizeGeneratedTitle("Billing \u2014 duplicate invoices")).toBe(
        "Billing - duplicate invoices",
      );
    }),
  );

  it.effect("accepts a plain single-line title", () =>
    Effect.gen(function* () {
      expect(yield* normalizeGeneratedTitle("Reasoning effort sorting bug in web app\n")).toBe(
        "Reasoning effort sorting bug in web app",
      );
    }),
  );

  it.effect("strips quotes, emphasis, a Title prefix, and a trailing period", () =>
    Effect.gen(function* () {
      expect(yield* normalizeGeneratedTitle('"Quarterly sales strategy"')).toBe(
        "Quarterly sales strategy",
      );
      expect(yield* normalizeGeneratedTitle("**Title: Project deadline change.**")).toBe(
        "Project deadline change",
      );
      expect(yield* normalizeGeneratedTitle("# Weekly   recap")).toBe("Weekly recap");
      expect(yield* normalizeGeneratedTitle("`Fix v2.0 release`")).toBe("Fix v2.0 release");
    }),
  );

  it.effect("rejects a multi-line reply", () =>
    Effect.gen(function* () {
      const rejection = yield* normalizeGeneratedTitle(HAIKU_REPLY).pipe(Effect.flip);

      expect(rejection).toBeInstanceOf(ConversationTitleRejected);
      expect(rejection.reason).toBe("multiline");
    }),
  );

  it.effect("rejects an empty result", () =>
    Effect.gen(function* () {
      const rejection = yield* normalizeGeneratedTitle('  "" ').pipe(Effect.flip);

      expect(rejection.reason).toBe("empty");
    }),
  );

  it.effect("rejects a sentence that is too long to be a title", () =>
    Effect.gen(function* () {
      const rejection = yield* normalizeGeneratedTitle(
        "I need more context to generate an appropriate title because the message is too vague on its own",
      ).pipe(Effect.flip);

      expect(rejection.reason).toBe("too_long");
    }),
  );
});

describe("fallbackTitle", () => {
  it("replaces a typographic dash in the message with a hyphen", () => {
    expect(fallbackTitle("Standups \u2014 keep or drop?")).toBe("Standups - keep or drop?");
  });

  it("uses the issue key instead of leaking external-reference transport into the title", () => {
    expect(
      fallbackTitle(
        'Investigate <ExternalReference provider="linear" identifier="REI-123" url="https://linear.app/acme/issue/REI-123" title="saved title" />',
      ),
    ).toBe("Investigate REI-123");
  });

  it("uses the first non-empty line with markdown markers removed", () => {
    expect(fallbackTitle("\n\n## read this: market trends\nthen research")).toBe(
      "read this: market trends",
    );
  });

  it("reduces mention tags to their labels", () => {
    expect(
      fallbackTitle('in <Mention type="circle" id="c1" label="General" /> i told sam something'),
    ).toBe("in General i told sam something");
    expect(fallbackTitle('ping <Mention type="member" id="m1" /> please')).toBe("ping please");
  });

  it("cuts a long line at a word boundary with an ellipsis", () => {
    const title = fallbackTitle(
      "in the convo i was just in, am i tripping when i think that fabia's like super wrong? tell me",
    );

    expect(title).toBe("in the convo i was just in, am i tripping when i think that…");
    expect(title.length).toBeLessThanOrEqual(FALLBACK_TITLE_MAX_LENGTH + 1);
  });

  it("falls back to the placeholder for a message without text", () => {
    expect(fallbackTitle("   \n  ")).toBe(PLACEHOLDER_TITLE);
  });
});

describe("needsGeneratedTitle", () => {
  it("is true for a missing, placeholder, multi-line, or oversized title", () => {
    expect(needsGeneratedTitle(null)).toBe(true);
    expect(needsGeneratedTitle(undefined)).toBe(true);
    expect(needsGeneratedTitle("")).toBe(true);
    expect(needsGeneratedTitle(PLACEHOLDER_TITLE)).toBe(true);
    expect(needsGeneratedTitle(HAIKU_REPLY)).toBe(true);
    expect(needsGeneratedTitle("x".repeat(201))).toBe(true);
  });

  it("is false for a generated or hand-typed title", () => {
    expect(needsGeneratedTitle("Fabia disagreement and Glue AI GTM research")).toBe(false);
    expect(needsGeneratedTitle("a".repeat(150))).toBe(false);
  });
});

describe("generateValidatedTitle", () => {
  const scripted = (outputs: ReadonlyArray<string>) =>
    Effect.gen(function* () {
      const attempts = yield* Ref.make(0);
      const generate = Ref.getAndUpdate(attempts, (count) => count + 1).pipe(
        Effect.map((attempt) => outputs[attempt] ?? ""),
      );

      return { attempts, generate };
    });

  it.effect("keeps a valid first sample", () =>
    Effect.gen(function* () {
      const { attempts, generate } = yield* scripted(["Test message"]);

      expect(yield* generateValidatedTitle({ generate, message: "test" })).toBe("Test message");
      expect(yield* Ref.get(attempts)).toBe(1);
    }),
  );

  it.effect("resamples once after a rejected reply", () =>
    Effect.gen(function* () {
      const { attempts, generate } = yield* scripted([HAIKU_REPLY, "Fabia disagreement review"]);

      expect(yield* generateValidatedTitle({ generate, message: "am i wrong?" })).toBe(
        "Fabia disagreement review",
      );
      expect(yield* Ref.get(attempts)).toBe(2);
    }),
  );

  it.effect("titles from the message when both samples are rejected", () =>
    Effect.gen(function* () {
      const { attempts, generate } = yield* scripted([HAIKU_REPLY, ""]);

      expect(
        yield* generateValidatedTitle({ generate, message: "research glue ai\nand more" }),
      ).toBe("research glue ai");
      expect(yield* Ref.get(attempts)).toBe(2);
    }),
  );

  it.effect("does not retry a provider failure", () =>
    Effect.gen(function* () {
      const attempts = yield* Ref.make(0);
      const generate = Ref.update(attempts, (count) => count + 1).pipe(
        Effect.zipRight(Effect.fail(new ProviderDown())),
      );

      const failure = yield* generateValidatedTitle({ generate, message: "test" }).pipe(
        Effect.flip,
      );

      expect(failure).toBeInstanceOf(ProviderDown);
      expect(yield* Ref.get(attempts)).toBe(1);
    }),
  );
});
