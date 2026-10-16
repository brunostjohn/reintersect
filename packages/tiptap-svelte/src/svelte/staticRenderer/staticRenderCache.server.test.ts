import type { JSONContent } from "@tiptap/core";
import { getSchema } from "@tiptap/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readOnlyRendererFor, renderContentHTML } from "./staticRenderCache";

vi.mock("@tiptap/core", async (importOriginal) => {
  const core = await importOriginal<typeof import("@tiptap/core")>();

  return { ...core, getSchema: vi.fn(core.getSchema) };
});

const paragraph = (text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

beforeEach(() => {
  vi.mocked(getSchema).mockClear();
});

describe("readOnlyRendererFor", () => {
  it("builds a content type's schema once per config", () => {
    const first = readOnlyRendererFor({ type: "comments", config: { editable: false } });
    const second = readOnlyRendererFor({ type: "comments", config: { editable: false } });
    const withoutTables = readOnlyRendererFor({
      type: "comments",
      config: { editable: false, tables: false },
    });

    expect(second).toBe(first);
    expect(first.schema.nodes.table).toBeDefined();
    expect(withoutTables.schema.nodes.table).toBeUndefined();
    expect(getSchema).toHaveBeenCalledTimes(2);
  });

  it("shares its schema with the static HTML renderer", () => {
    const html = renderContentHTML({
      content: paragraph("Shared schema"),
      type: "messages",
      config: { editable: false },
    });

    readOnlyRendererFor({ type: "messages", config: { editable: false } });

    expect(html).toBe("<p>Shared schema</p>");
    expect(getSchema).toHaveBeenCalledOnce();
  });
});
