import { getSchema } from "@tiptap/core";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { documentNode, textParagraphNode } from "#isomorphic/contentBuilders.ts";

vi.mock("@tiptap/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tiptap/core")>();

  return { ...actual, getSchema: vi.fn(actual.getSchema) };
});

describe("Tiptap schema construction", () => {
  it("builds no editor schema at import and builds each content type once, on first use", async () => {
    const { JsonContentSchema, validateTiptapDocument } = await import("#isomorphic/validators.ts");

    expect(JsonContentSchema).toBeDefined();
    expect(getSchema).not.toHaveBeenCalled();

    const document = documentNode([textParagraphNode("Hello")]);

    await Effect.runPromise(validateTiptapDocument({ type: "comments", document }));
    await Effect.runPromise(validateTiptapDocument({ type: "comments", document }));

    expect(getSchema).toHaveBeenCalledOnce();
  });
});
