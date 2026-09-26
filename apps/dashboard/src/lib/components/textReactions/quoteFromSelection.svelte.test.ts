import { describe, expect, it } from "vitest";
import { buildQuoteFromSelection } from "./quoteFromSelection";
import { readRangeAnchor } from "./selectionSnap.ts";

const renderPost = (bodyHtml: string) => {
  document.body.innerHTML = `<div data-anchor-kind="post" data-anchor-id="post-1" data-anchor-post-id="post-1" data-anchor-team-id="team-1">${bodyHtml}</div>`;
  const container = document.querySelector<HTMLElement>("[data-anchor-kind]");
  if (!container) throw new Error("missing fixture container");

  return container;
};

const readWholeContainer = (container: HTMLElement) => {
  const range = document.createRange();

  range.selectNodeContents(container);
  const current = readRangeAnchor(range);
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

    const quote = buildQuoteFromSelection({ current, type: "posts" });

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

    const quote = buildQuoteFromSelection({ current, type: "comments" });

    expect(quote.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "Fresh reply text" }] },
    ]);
  });

  it("drops images from the snapshot", () => {
    const container = renderPost(
      '<p>Before the chart</p><img src="https://example.com/chart.png" alt="Chart"><p>After the chart</p>',
    );
    const current = readWholeContainer(container);

    const quote = buildQuoteFromSelection({ current, type: "posts" });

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
    const current = readRangeAnchor(range);
    if (!current) throw new Error("fixture selection did not produce an anchor");

    const quote = buildQuoteFromSelection({ current, type: "posts" });

    expect(current.anchor.exact).toBe("onboarding checklist");
    expect(quote.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "onboarding checklist" }] },
    ]);
  });

  it("falls back to a plain paragraph when parsing yields no blocks", () => {
    const container = renderPost("<p>Plain words</p>");
    const current = { ...readWholeContainer(container), range: document.createRange() };

    const quote = buildQuoteFromSelection({ current, type: "posts" });

    expect(quote.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: current.text }] },
    ]);
  });
});
