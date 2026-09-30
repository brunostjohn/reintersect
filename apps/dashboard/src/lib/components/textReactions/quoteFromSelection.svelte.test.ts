import type { SelectionAnchorTarget } from "./types.ts";
import { describe, expect, it } from "vitest";
import { buildQuoteFromSelection } from "./quoteFromSelection";
import { readRangeAnchor } from "./selectionSnap.ts";

const POST_SOURCE = { kind: "post", id: "post-1" } as const;

const POST_TARGET: SelectionAnchorTarget = {
  ...POST_SOURCE,
  postId: "post-1",
  teamId: "team-1",
  rootReplyId: null,
  actions: { teamId: "team-1", canReact: () => true, react: () => undefined },
};

const postTarget = () => POST_TARGET;

const renderPost = (bodyHtml: string) => {
  document.body.innerHTML = `<div data-anchor-kind="post" data-anchor-id="post-1" data-anchor-post-id="post-1" data-anchor-team-id="team-1">${bodyHtml}</div>`;
  const container = document.querySelector<HTMLElement>("[data-anchor-kind]");
  if (!container) throw new Error("missing fixture container");

  return container;
};

const readWholeContainer = (container: HTMLElement) => {
  const range = document.createRange();

  range.selectNodeContents(container);
  const current = readRangeAnchor(range, postTarget);
  if (!current) throw new Error("fixture selection did not produce an anchor");

  return current;
};

Range.prototype.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 0, height: 0 });

describe("buildQuoteFromSelection", () => {
  it("keeps bold and mention markup in the quote content", () => {
    const container = renderPost(
      '<p>Ask <span data-type="mention" data-id="user-1" data-text="Priya" data-mention-type="user">@Priya</span> about <strong>the launch</strong></p>',
    );
    const current = readWholeContainer(container);

    const quote = buildQuoteFromSelection({ current, type: "posts", source: POST_SOURCE });

    expect(quote.type).toBe("quote");
    expect(quote.attrs).toEqual({ source: { kind: "post", id: "post-1" }, anchor: current.anchor });
    expect(quote.content).toEqual([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Ask " },
          {
            type: "mention",
            attrs: expect.objectContaining({ id: "user-1", text: "Priya", itemType: "user" }),
          },
          { type: "text", text: " about " },
          { type: "text", text: "the launch", marks: [{ type: "bold" }] },
        ],
      },
    ]);
  });

  it("drops nested quote nodes from the snapshot", () => {
    const container = renderPost(
      '<blockquote data-quote="" data-quote-source=\'{"kind":"post","id":"post-0"}\' data-quote-anchor=\'{"exact":"Old","prefix":"","suffix":"","start":0}\'><div class="rei-quote-body"><p>Old</p></div></blockquote><p>Fresh reply text</p>',
    );
    const current = readWholeContainer(container);

    const quote = buildQuoteFromSelection({ current, type: "comments", source: POST_SOURCE });

    expect(quote.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "Fresh reply text" }] },
    ]);
  });

  it("drops images from the snapshot", () => {
    const container = renderPost(
      '<p>Before the chart</p><img src="https://example.com/chart.png" alt="Chart"><p>After the chart</p>',
    );
    const current = readWholeContainer(container);

    const quote = buildQuoteFromSelection({ current, type: "posts", source: POST_SOURCE });

    expect(quote.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "Before the chart" }] },
      { type: "paragraph", content: [{ type: "text", text: "After the chart" }] },
    ]);
  });

  it("quotes the whole words of a selection that starts and ends mid-word", () => {
    const container = renderPost("<p>Ship the onboarding checklist today</p>");
    const text = container.querySelector("p")?.firstChild;
    if (!text) throw new Error("missing fixture text");

    const range = document.createRange();

    range.setStart(text, 11);
    range.setEnd(text, 25);
    const current = readRangeAnchor(range, postTarget);
    if (!current) throw new Error("fixture selection did not produce an anchor");

    const quote = buildQuoteFromSelection({ current, type: "posts", source: POST_SOURCE });

    expect(current.anchor.exact).toBe("onboarding checklist");
    expect(quote.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "onboarding checklist" }] },
    ]);
  });

  it("quotes only selected text from a nested list item, retaining its inline marks", () => {
    const container = renderPost(
      "<ul><li><p>Parent point</p><ul><li><p>Basically: it scales <strong>nicely</strong></p></li></ul></li></ul>",
    );
    const paragraph = container.querySelector("ul ul li p");
    const firstText = paragraph?.firstChild;
    const lastText = paragraph?.querySelector("strong")?.firstChild;
    if (!(firstText && lastText)) throw new Error("missing nested list text");

    const range = document.createRange();
    range.setStart(firstText, "Basically: ".length);
    range.setEnd(lastText, lastText.textContent?.length ?? 0);
    const current = readRangeAnchor(range, postTarget);
    if (!current) throw new Error("fixture selection did not produce an anchor");

    const quote = buildQuoteFromSelection({ current, type: "posts", source: POST_SOURCE });

    expect(quote.content).toEqual([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "it scales " },
          { type: "text", text: "nicely", marks: [{ type: "bold" }] },
        ],
      },
    ]);
  });

  it("preserves a selected nested list item without adding its unselected parent bullet", () => {
    const container = renderPost(
      "<ul><li><p>Parent point</p><ul><li><p>Basically: it scales nicely</p></li><li><p>Next point</p></li></ul></li></ul>",
    );
    const firstText = container.querySelector("ul ul li p")?.firstChild;
    const secondText = container.querySelectorAll("ul ul li p").item(1).firstChild;
    if (!(firstText && secondText)) throw new Error("missing nested list text");

    const range = document.createRange();
    range.setStart(firstText, 0);
    range.setEnd(firstText, firstText.textContent?.length ?? 0);
    const first = readRangeAnchor(range, postTarget);
    if (!first) throw new Error("fixture selection did not produce an anchor");

    expect(
      buildQuoteFromSelection({ current: first, type: "posts", source: POST_SOURCE }).content,
    ).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Basically: it scales nicely" }],
              },
            ],
          },
        ],
      },
    ]);

    range.setEnd(secondText, secondText.textContent?.length ?? 0);
    const both = readRangeAnchor(range, postTarget);
    if (!both) throw new Error("fixture selection did not produce an anchor");

    expect(
      buildQuoteFromSelection({ current: both, type: "posts", source: POST_SOURCE }).content,
    ).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Basically: it scales nicely" }],
              },
            ],
          },
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Next point" }] }],
          },
        ],
      },
    ]);
  });

  it("keeps a selected parent bullet when nested siblings are unselected", () => {
    const container = renderPost(
      "<ul><li><p>Parent</p><ul><li><p>One</p></li><li><p>Two</p></li></ul></li></ul>",
    );
    const parentText = container.querySelector("ul > li > p")?.firstChild;
    const childText = container.querySelector("ul ul li p")?.firstChild;
    if (!(parentText && childText)) throw new Error("missing list text");

    const range = document.createRange();
    range.setStart(parentText, 0);
    range.setEnd(parentText, parentText.textContent?.length ?? 0);
    const parent = readRangeAnchor(range, postTarget);
    if (!parent) throw new Error("fixture selection did not produce an anchor");

    expect(
      buildQuoteFromSelection({ current: parent, type: "posts", source: POST_SOURCE }).content,
    ).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Parent" }] }],
          },
        ],
      },
    ]);

    range.setEnd(childText, childText.textContent?.length ?? 0);
    const parentAndChild = readRangeAnchor(range, postTarget);
    if (!parentAndChild) throw new Error("fixture selection did not produce an anchor");

    expect(
      buildQuoteFromSelection({ current: parentAndChild, type: "posts", source: POST_SOURCE })
        .content,
    ).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "Parent" }] },
              {
                type: "bulletList",
                content: [
                  {
                    type: "listItem",
                    content: [{ type: "paragraph", content: [{ type: "text", text: "One" }] }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ]);
  });

  it("keeps the bullet around a full multi-paragraph list item", () => {
    const container = renderPost("<ul><li><p>First paragraph</p><p>Second paragraph</p></li></ul>");
    const paragraphs = container.querySelectorAll("li > p");
    const firstText = paragraphs.item(0).firstChild;
    const lastText = paragraphs.item(1).firstChild;
    if (!(firstText && lastText)) throw new Error("missing list text");

    const range = document.createRange();
    range.setStart(firstText, 0);
    range.setEnd(lastText, lastText.textContent?.length ?? 0);
    const current = readRangeAnchor(range, postTarget);
    if (!current) throw new Error("fixture selection did not produce an anchor");

    expect(
      buildQuoteFromSelection({ current, type: "posts", source: POST_SOURCE }).content,
    ).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "First paragraph" }] },
              { type: "paragraph", content: [{ type: "text", text: "Second paragraph" }] },
            ],
          },
        ],
      },
    ]);
  });

  it("does not add an empty parent bullet when a selection crosses list levels", () => {
    const container = renderPost(
      "<ul><li><p>Parent point</p><ul><li><p>Child point</p></li></ul></li><li><p>Sibling point</p></li></ul>",
    );
    const childText = container.querySelector("ul ul li p")?.firstChild;
    const siblingText = container.querySelector("ul > li + li > p")?.firstChild;
    if (!(childText && siblingText)) throw new Error("missing list text");

    const range = document.createRange();
    range.setStart(childText, 0);
    range.setEnd(siblingText, siblingText.textContent?.length ?? 0);
    const current = readRangeAnchor(range, postTarget);
    if (!current) throw new Error("fixture selection did not produce an anchor");

    const quote = buildQuoteFromSelection({ current, type: "posts", source: POST_SOURCE });

    expect(quote.content).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Child point" }] }],
          },
        ],
      },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Sibling point" }] }],
          },
        ],
      },
    ]);
  });

  it("falls back to a plain paragraph when parsing yields no blocks", () => {
    const container = renderPost("<p>Plain words</p>");
    const current = { ...readWholeContainer(container), range: document.createRange() };

    const quote = buildQuoteFromSelection({ current, type: "posts", source: POST_SOURCE });

    expect(quote.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: current.text }] },
    ]);
  });
});
