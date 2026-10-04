// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { Array } from "effect";
import { describe, expect, it, vi } from "vitest";
import { paragraphOutputSpec } from "./jumboParagraph";
import { renderStaticHTML } from "./staticRenderCache";

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/video-player", () => ({
  findActiveCue: vi.fn(),
  loadMediaElements: vi.fn(async () => undefined),
  probeVideoFile: vi.fn(),
  VideoController: class MockVideoController {},
  VideoPauseOverlay: vi.fn(),
  VideoReactionMarkers: vi.fn(),
  VideoSurface: vi.fn(),
  VideoTranscriptPanel: vi.fn(),
}));

const emoji = (name: string): JSONContent => ({ type: "emoji", attrs: { name } });

const paragraphDoc = (content: JSONContent[]): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});

const render = (content: JSONContent[], memoKey: string) =>
  renderStaticHTML({
    content: paragraphDoc(content),
    type: "comments",
    config: {},
    memoKey,
  });

describe("jumbo emoji paragraphs", () => {
  it("marks an emoji-only paragraph as jumbo", () => {
    const html = render([emoji("tada"), emoji("rocket"), emoji("fire")], "jumbo-three");

    expect(html.startsWith('<p class="emoji-jumbo">')).toBe(true);
  });

  it("keeps whitespace and custom emoji inside a jumbo paragraph", () => {
    const html = render(
      [
        emoji("tada"),
        { type: "text", text: " " },
        { type: "customEmoji", attrs: { id: "emoji-shipit", name: "shipit" } },
      ],
      "jumbo-mixed-kinds",
    );

    expect(html.startsWith('<p class="emoji-jumbo">')).toBe(true);
  });

  it("leaves a paragraph with words unmarked", () => {
    const html = render([emoji("tada"), { type: "text", text: " shipped" }], "jumbo-words");

    expect(html.startsWith("<p>")).toBe(true);
    expect(html).not.toContain("emoji-jumbo");
  });

  it("leaves a paragraph with more than six emoji unmarked", () => {
    const html = render(
      Array.makeBy(7, () => emoji("tada")),
      "jumbo-seven",
    );

    expect(html.startsWith("<p>")).toBe(true);
    expect(html).not.toContain("emoji-jumbo");
  });

  it("renders an empty paragraph with the stock spec", () => {
    expect(paragraphOutputSpec([])).toEqual(["p", {}, 0]);
  });
});
