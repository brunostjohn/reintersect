import type { JSONContent } from "@tiptap/core";
import { getSchema } from "@tiptap/core";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import InteractiveContent from "./InteractiveContent.svelte";

vi.mock("@tiptap/core", async (importOriginal) => {
  const core = await importOriginal<typeof import("@tiptap/core")>();

  return { ...core, getSchema: vi.fn(core.getSchema) };
});

const paragraph = (text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const renderBody = (content: JSONContent) =>
  render(InteractiveContent, { props: { content, type: "posts", config: { compactProse: true } } })
    .body;

describe("InteractiveContent on the server", () => {
  it("renders each document with one schema per content type and config", () => {
    vi.mocked(getSchema).mockClear();

    const first = renderBody(paragraph("First reply"));
    const second = renderBody(paragraph("Second reply"));

    expect(first).toContain("<p>First reply</p>");
    expect(second).toContain("<p>Second reply</p>");
    expect(second).not.toContain("First reply");
    expect(getSchema).toHaveBeenCalledOnce();
  });
});
