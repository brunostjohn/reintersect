import type { JSONContent } from "@tiptap/core";
import type { AppStreamEvent } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { conversationTitle, documentType, firstText } from "./title";
import { AppStreamEventBody } from "./types";

const EMPTY_DOCUMENT: JSONContent = { type: "doc", content: [] };

const event = (overrides: Partial<AppStreamEvent> = {}) =>
  ({
    source: "reintersect",
    title: Option.none(),
    body: AppStreamEventBody.Markdown({ markdown: "" }),
    threadKey: Option.none(),
    persona: { displayName: Option.none(), avatarUrl: Option.none() },
    idempotencyKey: Option.none(),
    ...overrides,
  }) satisfies AppStreamEvent;

const documentWith = (...texts: ReadonlyArray<string>): JSONContent => ({
  type: "doc",
  content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});

describe("conversationTitle", () => {
  it("prefers the trimmed sender title", () => {
    expect(
      conversationTitle({
        event: event({
          title: Option.some("  Release 1.2  "),
          body: AppStreamEventBody.Markdown({ markdown: "# Ignored" }),
        }),
        content: documentWith("Also ignored"),
        streamName: "Deploy bot",
      }),
    ).toBe("Release 1.2");
  });

  it("falls back to the first Markdown line when the title is blank", () => {
    expect(
      conversationTitle({
        event: event({
          title: Option.some("   "),
          body: AppStreamEventBody.Markdown({ markdown: "## Deploy finished\n\nAll good." }),
        }),
        content: EMPTY_DOCUMENT,
        streamName: "Deploy bot",
      }),
    ).toBe("Deploy finished");
  });

  it("falls back to the first document text", () => {
    expect(
      conversationTitle({
        event: event(),
        content: documentWith("   ", "  Nightly backup done  "),
        streamName: "Deploy bot",
      }),
    ).toBe("Nightly backup done");
  });

  it("falls back to the stream name when nothing has text", () => {
    expect(
      conversationTitle({ event: event(), content: EMPTY_DOCUMENT, streamName: "Deploy bot" }),
    ).toBe("Deploy bot");
  });
});

describe("firstText", () => {
  it("finds nested text depth first", () => {
    expect(firstText(documentWith("", "second"))).toEqual(Option.some("second"));
    expect(firstText(EMPTY_DOCUMENT)).toEqual(Option.none());
  });
});

describe("documentType", () => {
  it("appends comments to an existing thread and posts otherwise", () => {
    expect(documentType(Option.some({ id: "post" }))).toBe("comments");
    expect(documentType(Option.none())).toBe("posts");
  });
});
