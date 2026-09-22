// @vitest-environment jsdom

import { projectPreviewSegments } from "@reintersect/tiptap/isomorphic/projection";
import { expect, it } from "vitest";
import { linearDescriptionDocument } from "./linearDescription";

it("projects Markdown headings, lists and emphasis into the shared excerpt", () => {
  const document = linearDescriptionDocument(
    "## Problem\n\nUpload **files** safely.\n\n- First item\n- Second item",
  );
  const segments = projectPreviewSegments(document);
  expect(document.content?.[0]?.type).toBe("heading");
  expect(document.content?.[2]?.type).toBe("bulletList");
  expect(segments).toContainEqual(
    expect.objectContaining({
      type: "text",
      text: "Problem",
      marks: expect.objectContaining({ bold: true }),
    }),
  );
  expect(segments).toContainEqual(
    expect.objectContaining({
      type: "text",
      text: "files",
      marks: expect.objectContaining({ bold: true }),
    }),
  );
  expect(JSON.stringify(segments)).not.toContain("## Problem");
  expect(segments).toContainEqual(expect.objectContaining({ type: "text", text: "· " }));
});

it("keeps HTML inert and drops link destinations and remote image loads", () => {
  const document = linearDescriptionDocument(
    "<script>alert(1)</script>\n\n[danger](javascript:alert(1)) ![alt](https://example.com/image.png)",
  );
  const encoded = JSON.stringify(document);
  expect(encoded).not.toContain("alert(1)");
  expect(encoded).not.toContain("javascript:");
  expect(encoded).not.toContain("example.com/image.png");
  expect(encoded).not.toContain('"type":"image"');
});

it.each([
  ["Before\n\n| Column |\n| --- |\n| Cell |\n\nAfter", ["Before", "Column", "Cell", "After"]],
  ["+++ Summary\n\nDetails **inside**\n\n+++", ["+++ Summary", "Details", "inside"]],
  ["- [x] Done\n- [ ] Todo", ["Done", "Todo"]],
  ["https://linear.app/example/issue/REI-123", ["https://linear.app/example/issue/REI-123"]],
])("preserves readable excerpt content for %s", (markdown, expected) => {
  const segments = projectPreviewSegments(linearDescriptionDocument(markdown));
  const text = segments
    .map((segment) => (segment.type === "text" ? segment.text : segment.attrs.text))
    .join("");

  for (const value of expected) expect(text).toContain(value);
});

it("keeps raw embed markup inert", () => {
  const html = '<iframe src="https://example.com/embed"></iframe>';
  const segments = projectPreviewSegments(linearDescriptionDocument(html));

  expect(segments).toEqual([]);
});

it("extracts readable text from inline and nested HTML", () => {
  const segments = projectPreviewSegments(
    linearDescriptionDocument(
      'Before <strong>literal</strong> after\n\n- <img src="https://example.com/image.png" onerror="alert(1)">',
    ),
  );
  const text = segments
    .map((segment) => (segment.type === "text" ? segment.text : segment.attrs.text))
    .join("");

  expect(text).toContain("Before literal after");
  expect(text).not.toContain("<img");
  expect(segments.every((segment) => segment.type === "text" && !segment.marks.bold)).toBe(true);
});

it("cleans HTML README headers while preserving literal code examples", () => {
  const document = linearDescriptionDocument(
    '<p align="center"><img src="icon.svg" width="80" alt="Logo" /></p><h1 align="center">Reintersect</h1>\n\n## What is this?\n\nA home for **teams** &amp; work.\n\n`<p>example</p>`\n\n```html\n<img src="example.png">\n```',
  );
  const text = JSON.stringify(document);
  expect(text).not.toContain("align=");
  expect(text).not.toContain("icon.svg");
  expect(text).toContain("Reintersect");
  expect(text).toContain("What is this?");
  expect(document.content?.[0]?.type).toBe("heading");
  expect(document.content?.[1]?.type).toBe("heading");
  expect(text).toContain("<p>example</p>");
  expect(document.content).toContainEqual(expect.objectContaining({ type: "codeBlock" }));
});
