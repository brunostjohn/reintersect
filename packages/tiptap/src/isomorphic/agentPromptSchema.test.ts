// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { getBaseExtensions } from "./extensions";

const editors: Editor[] = [];

const makeEditor = (content: string) => {
  const editor = new Editor({
    content,
    element: document.createElement("div"),
    extensions: getBaseExtensions({ type: "agentPrompt" }),
  });
  editors.push(editor);

  return editor;
};

const nodeNames = (content: JSONContent): string[] => [
  ...(content.type === undefined ? [] : [content.type]),
  ...(content.content ?? []).flatMap(nodeNames),
];

const markNames = (content: JSONContent): string[] => [
  ...(content.marks ?? []).map((mark) => mark.type),
  ...(content.content ?? []).flatMap(markNames),
];

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

describe("agentPrompt schema", () => {
  it("keeps bullet lists", () => {
    const editor = makeEditor("<ul><li><p>first</p></li><li><p>second</p></li></ul>");

    expect(nodeNames(editor.getJSON())).toContain("bulletList");
    expect(editor.getText()).toContain("first");
  });

  it("keeps ordered lists", () => {
    const editor = makeEditor("<ol><li><p>first</p></li></ol>");

    expect(nodeNames(editor.getJSON())).toContain("orderedList");
  });

  it("keeps mentions", () => {
    const editor = makeEditor(
      '<p>hey <span data-type="mention" data-id="post-1" data-text="Onboarding" data-mention-type="post"></span></p>',
    );

    expect(nodeNames(editor.getJSON())).toContain("mention");
  });

  it("keeps custom emoji", () => {
    const editor = makeEditor(
      '<p>ship it <span data-type="customEmoji" data-id="emoji-1" data-name="party">:party:</span></p>',
    );

    expect(nodeNames(editor.getJSON())).toContain("customEmoji");
    expect(editor.getText()).toBe("ship it :party:");
  });

  it("drops headings", () => {
    const editor = makeEditor("<h1>Title</h1>");

    expect(nodeNames(editor.getJSON())).not.toContain("heading");
    expect(editor.getText()).toContain("Title");
  });

  it("drops bold, italic, underline and strike marks", () => {
    const editor = makeEditor(
      "<p><strong>bold</strong> <em>italic</em> <u>under</u> <s>struck</s></p>",
    );

    expect(markNames(editor.getJSON())).toStrictEqual([]);
    expect(editor.getText()).toBe("bold italic under struck");
  });

  it("drops links, code and code blocks", () => {
    const editor = makeEditor(
      '<p><a href="https://example.com">link</a> <code>inline</code></p><pre><code>block</code></pre>',
    );

    expect(markNames(editor.getJSON())).toStrictEqual([]);
    expect(nodeNames(editor.getJSON())).not.toContain("codeBlock");
  });

  it("drops images, files and blockquotes", () => {
    const editor = makeEditor(
      '<blockquote><p>quoted</p></blockquote><img src="https://example.com/a.png" />',
    );

    const names = nodeNames(editor.getJSON());

    expect(names).not.toContain("image");
    expect(names).not.toContain("file");
    expect(names).not.toContain("blockquote");
  });
});
