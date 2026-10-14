// @vitest-environment jsdom

import type { PresetType } from "#svelte/editor/presets/index.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import MaybeStaticContent from "./MaybeStaticContent.svelte";

vi.mock("#svelte/nodes/linkPreview/LinkPreviewHost.svelte", async () => ({
  default: (await import("./LinkPreviewHostStub.test.svelte")).default,
}));

const emptyComponent = vi.hoisted(() => async () => ({
  default: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
}));

vi.mock("./StaticContent.svelte", emptyComponent);
vi.mock("./InteractiveContent.svelte", emptyComponent);
vi.mock("#svelte/nodes/image/gallery/GalleryHost.svelte", emptyComponent);

const RICH_CONTENT_INTERACTIVE_KEY = Symbol.for("@reintersect/tiptap/rich-content-interactive");

const CONTENT = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "A link",
          marks: [{ type: "link", attrs: { href: "https://example.com/articles/links" } }],
        },
      ],
    },
  ],
};

const PLAIN_CONTENT = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "No links here" }] }],
};

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (type: PresetType, interactive: boolean, content: object = CONTENT) => {
  mounted.push(
    mount(MaybeStaticContent, {
      target: document.body,
      props: {
        content,
        type,
        config: {},
        memoKey: `link-preview-${type}-${interactive}`,
        "data-testid": "content-root",
      },
      context: new Map([[RICH_CONTENT_INTERACTIVE_KEY, { current: interactive }]]),
    }),
  );
  flushSync();

  return document.querySelector<HTMLElement>('[data-testid="link-preview-host"]');
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("MaybeStaticContent link preview", () => {
  it.each<PresetType>(["posts", "comments", "decisions"])(
    "mounts the host on the content root for interactive %s",
    (type) => {
      expect(render(type, true)?.dataset.root).toBe("content-root");
    },
  );

  it("skips the host while the row is not interactive", () => {
    expect(render("posts", false)).toBeNull();
  });

  it.each<PresetType>(["messages", "title", "agentPrompt"])("skips the host for %s", (type) => {
    expect(render(type, true)).toBeNull();
  });

  it("skips the host when the content holds no links", () => {
    expect(render("comments", true, PLAIN_CONTENT)).toBeNull();
  });
});
