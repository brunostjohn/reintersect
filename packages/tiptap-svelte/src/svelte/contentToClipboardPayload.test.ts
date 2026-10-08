// @vitest-environment jsdom
import type { JSONContent } from "@tiptap/core";
import {
  getBaseExtensions,
  isReintersectClipboardHtml,
  TiptapContentTypeSchema,
} from "@reintersect/tiptap/isomorphic";
import { generateJSON } from "@tiptap/html/server";
import { describe, expect, it } from "vitest";
import { contentToClipboardPayload } from "./contentToClipboardPayload";

describe("contentToClipboardPayload", () => {
  it.each(["posts", "comments", "messages"] as const)(
    "preserves the source upload when the browser resolves clipboard image URLs for %s",
    (type) => {
      const uploadId = "z30jtlvge2qxx6rei6h6ao5w";
      const payload = contentToClipboardPayload(
        {
          type: "doc",
          content: [{ type: "image", attrs: { id: uploadId, src: uploadId } }],
        },
        type,
      );
      const clipboard = new DOMParser().parseFromString(payload.html, "text/html");
      const image = clipboard.querySelector("img");
      if (!image) throw new Error("Missing copied image");
      image.setAttribute("src", `https://app.example/circles/test/conversation/${uploadId}`);

      const parsed = generateJSON(clipboard.body.innerHTML, getBaseExtensions({ type }));
      expect(parsed.content?.[0]?.attrs).toMatchObject({ id: uploadId, src: uploadId });
    },
  );

  it.each(TiptapContentTypeSchema.literals)("separates blocks for %s content", (type) => {
    const content: JSONContent = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "First paragraph" }] },
        { type: "paragraph", content: [{ type: "text", text: "Second paragraph" }] },
      ],
    };

    expect(contentToClipboardPayload(content, type).text).toBe(
      "First paragraph\n\nSecond paragraph",
    );
  });

  it("preserves whitespace inside code blocks", () => {
    const content: JSONContent = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before" }] },
        {
          type: "codeBlock",
          attrs: { language: "typescript" },
          content: [{ type: "text", text: "const run = () => {\n  return true;\n};" }],
        },
        { type: "paragraph", content: [{ type: "text", text: "After" }] },
      ],
    };

    expect(contentToClipboardPayload(content, "messages").text).toBe(
      "Before\n\nconst run = () => {\n  return true;\n};\n\nAfter",
    );

    const payload = contentToClipboardPayload(content, "messages");
    expect(payload.html).toContain('class="language-typescript"');
    expect(generateJSON(payload.html, getBaseExtensions({ type: "messages" }))).toEqual(content);
  });

  it("preserves mentions in both clipboard flavors", () => {
    const content: JSONContent = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Hello " },
            {
              type: "mention",
              attrs: {
                id: "person-1",
                itemType: "person",
                text: "Ada",
                emoji: "👋",
                contextLabel: "People",
              },
            },
            { type: "text", text: "!" },
          ],
        },
      ],
    };

    const payload = contentToClipboardPayload(content, "messages");

    expect(payload.text).toBe("Hello @Ada!");
    expect(isReintersectClipboardHtml(payload.html)).toBe(true);
    expect(payload.html).toContain('data-type="mention"');
    expect(payload.html).toContain('data-id="person-1"');
    expect(payload.html).toContain('data-text="Ada"');
    expect(payload.html).toContain('data-mention-type="person"');
    expect(payload.html).toContain('data-mention-emoji="👋"');
    expect(payload.html).toContain('data-mention-context="People"');

    const parsed = generateJSON(payload.html, getBaseExtensions({ type: "messages" }));
    expect(parsed.content?.[0]?.content?.[1]).toMatchObject({
      type: "mention",
      attrs: {
        id: "person-1",
        itemType: "person",
        text: "Ada",
        emoji: "👋",
        contextLabel: "People",
      },
    });
  });

  it("uses the canonical file and image serializers", () => {
    const content: JSONContent = {
      type: "doc",
      content: [
        {
          type: "file",
          attrs: {
            id: "file-1",
            title: "report.pdf",
            type: "application/pdf",
            size: 2048,
          },
        },
        {
          type: "image",
          attrs: {
            id: "image-1",
            src: "https://example.com/photo.png",
            alt: "A photo",
            title: "photo.png",
            width: 640,
            height: 480,
            blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
          },
        },
      ],
    };

    const payload = contentToClipboardPayload(content, "posts");

    expect(payload.html).toContain("<file ");
    expect(payload.html).not.toContain("<a ");
    expect(payload.html).toContain('data-id="file-1"');
    expect(payload.html).toContain('<img src="https://example.com/photo.png"');

    const parsed = generateJSON(payload.html, getBaseExtensions({ type: "posts" }));
    expect(parsed.content?.[0]).toMatchObject({
      type: "file",
      attrs: {
        id: "file-1",
        title: "report.pdf",
        type: "application/pdf",
      },
    });
    expect(parsed.content?.[1]).toMatchObject({
      type: "image",
      attrs: {
        id: "image-1",
        src: "https://example.com/photo.png",
        alt: "A photo",
        title: "photo.png",
        width: 640,
        height: 480,
        blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
      },
    });
  });
});
