import type { JSONContent } from "@tiptap/core";
import type { CirclePost } from "$lib/components/teams/types";
import { describe, expect, it } from "vitest";
import { feedImagePreloads } from "./feedImagePreloads";

const image = (src: string, dimensions = {}) => ({
  type: "image",
  attrs: { src, title: "photo.png", ...dimensions },
});
const post = (...content: JSONContent[]) => ({
  content: { type: "doc", content } as CirclePost["content"],
  currentDecision: undefined,
});

describe("circle feed image preloads", () => {
  it("limits work to the first six posts and deduplicates their preview images", () => {
    const posts = Array.from({ length: 8 }, (_, index) => post(image(`upload${index}`)));
    const preloads = feedImagePreloads(posts, false);

    expect(preloads).toHaveLength(6);
    expect(preloads.at(-1)?.sources?.[0]?.srcset).toContain("/upload5/");
    expect(
      feedImagePreloads([post(image("duplicate")), post(image("duplicate"))], false),
    ).toHaveLength(1);
    expect(feedImagePreloads([], false)).toEqual([]);
  });

  it.each([false, true])("skips images beyond the rendered preview (phone: %s)", (isPhone) => {
    const paragraphs = Array.from({ length: 20 }, () => ({
      type: "paragraph",
      content: [{ type: "text", text: "A paragraph before the image." }],
    }));

    expect(feedImagePreloads([post(...paragraphs, image("hidden"))], isPhone)).toEqual([]);
  });

  it("matches the renderer's responsive AVIF request and keeps external URLs intact", () => {
    const [upload, external] = feedImagePreloads(
      [
        post(image("upload", { width: 300, height: 600 })),
        post(image("https://example.com/photo.png")),
      ],
      false,
    );

    expect(upload?.sources?.[0]?.type).toBe("image/avif");
    expect(upload?.src).toContain("f=webp");
    expect(upload?.sources?.[0]?.srcset).toContain("f=avif");
    expect(upload?.sources?.[0]?.srcset).not.toContain("f=webp");
    expect(upload?.sizes).toBe("(max-width: 265px) calc(100vw - 66px), 200px");
    expect(external?.src).toBe("https://example.com/photo.png");
    expect(external?.sources?.[0]?.srcset).toBeUndefined();
  });
});
