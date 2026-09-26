// @vitest-environment jsdom
import { TEXT_ANCHOR_EXACT_MAX_LENGTH } from "@reintersect/tiptap/isomorphic";
import { describe, expect, it } from "vitest";
import { quoteProvenanceFromRange, readAnchorSource } from "./quoteProvenance";

const anchored = (attributes: string, body = "<p>Ship it on Friday</p>") => {
  document.body.innerHTML = `<div id="container" ${attributes}>${body}</div>`;
  const container = document.querySelector<HTMLElement>("#container");
  if (!container) throw new Error("fixture failed to mount");

  return container;
};

describe("readAnchorSource", () => {
  it("decodes the anchor kind and id", () => {
    const container = anchored('data-anchor-kind="reply" data-anchor-id="reply-1"');

    expect(readAnchorSource(container)).toEqual({ kind: "reply", id: "reply-1" });
  });

  it("returns null without an anchor id", () => {
    const container = anchored('data-anchor-kind="post"');

    expect(readAnchorSource(container)).toBeNull();
  });

  it("returns null for an unknown kind", () => {
    const container = anchored('data-anchor-kind="message" data-anchor-id="message-1"');

    expect(readAnchorSource(container)).toBeNull();
  });
});

describe("quoteProvenanceFromRange", () => {
  it("returns the source and anchor for a range inside one container", () => {
    const container = anchored('data-anchor-kind="post" data-anchor-id="post-1"');
    const text = container.querySelector("p")?.firstChild;
    if (!text) throw new Error("text not found");
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 7);

    expect(quoteProvenanceFromRange({ container, range })).toMatchObject({
      source: { kind: "post", id: "post-1" },
      anchor: { exact: "Ship it" },
    });
  });

  it("returns null for a range spanning two anchor containers", () => {
    document.body.innerHTML =
      '<div data-anchor-kind="post" data-anchor-id="post-1"><p>First body</p></div><div data-anchor-kind="reply" data-anchor-id="reply-1"><p>Second body</p></div>';
    const [first, second] = Array.from(
      document.querySelectorAll<HTMLElement>("[data-anchor-kind]"),
    );
    const firstText = first?.querySelector("p")?.firstChild;
    const secondText = second?.querySelector("p")?.firstChild;
    if (!(first && firstText && secondText)) throw new Error("fixture nodes not found");
    const range = document.createRange();
    range.setStart(firstText, 0);
    range.setEnd(secondText, 6);

    expect(quoteProvenanceFromRange({ container: first, range })).toBeNull();
  });

  it("returns null for a passage longer than the anchor limit", () => {
    const container = anchored(
      'data-anchor-kind="post" data-anchor-id="post-1"',
      `<p>${"a".repeat(TEXT_ANCHOR_EXACT_MAX_LENGTH + 1)}</p>`,
    );
    const range = document.createRange();
    range.selectNodeContents(container);

    expect(quoteProvenanceFromRange({ container, range })).toBeNull();
  });
});
