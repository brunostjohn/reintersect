// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { buildClipboardPayload, handleCanonicalCopy } from "./copyCanonicalizer";

const CONTENT_HTML =
  '<h2 class="tiptap-heading">External signals</h2><p><strong>Hiring pace</strong> is accelerating</p><ul><li><p>one</p></li><li><p>two</p></li></ul>';

const setup = () => {
  document.body.innerHTML = `<div id="container"><div class="tiptapEditor read-only">${CONTENT_HTML}</div></div><p id="outside">outside</p>`;
  const container = document.querySelector<HTMLElement>("#container");
  const editor = document.querySelector<HTMLElement>(".tiptapEditor");
  if (!(container && editor)) throw new Error("fixture failed to mount");
  return { container, editor };
};

const rangeOverNodeContents = (node: Node) => {
  const range = document.createRange();
  range.selectNodeContents(node);
  return range;
};

describe("buildClipboardPayload", () => {
  it("wraps a full selection in the origin marker without leaking wrapper divs", () => {
    const { container, editor } = setup();
    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "External signals\nHiring pace is accelerating\none\ntwo",
    });

    expect(payload?.html).toBe(`<div data-rei-content="1">${CONTENT_HTML}</div>`);
    expect(payload?.html).not.toContain("tiptapEditor");
    expect(payload?.text).toBe("External signals\nHiring pace is accelerating\none\ntwo");
  });

  it("re-wraps partial selections in their semantic ancestors", () => {
    const { container } = setup();
    const itemText = document.querySelector("li > p")?.firstChild;
    if (!itemText) throw new Error("list item text not found");
    const range = document.createRange();
    range.setStart(itemText, 0);
    range.setEnd(itemText, 3);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "one" });

    expect(payload?.html).toBe('<div data-rei-content="1"><ul><li><p>one</p></li></ul></div>');
  });

  it("keeps mark context when selecting inside a strong element", () => {
    const { container } = setup();
    const strongText = document.querySelector("strong")?.firstChild;
    if (!strongText) throw new Error("strong text not found");
    const range = document.createRange();
    range.setStart(strongText, 0);
    range.setEnd(strongText, 6);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "Hiring" });

    expect(payload?.html).toBe('<div data-rei-content="1"><p><strong>Hiring</strong></p></div>');
  });

  it("returns null when the selection reaches outside the container", () => {
    const { container } = setup();
    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(document.body)],
      container,
      plainText: "everything",
    });

    expect(payload).toBeNull();
  });

  it("returns null for empty or collapsed selections", () => {
    const { container, editor } = setup();
    const collapsed = document.createRange();
    collapsed.setStart(editor, 0);
    collapsed.collapse(true);

    expect(buildClipboardPayload({ ranges: [], container, plainText: "" })).toBeNull();
    expect(buildClipboardPayload({ ranges: [collapsed], container, plainText: "" })).toBeNull();
  });

  it("serializes multiple ranges in order under one marker root", () => {
    const { container } = setup();
    const heading = document.querySelector("h2");
    const secondItem = document.querySelectorAll("li").item(1);
    if (!(heading && secondItem)) throw new Error("fixture nodes not found");

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(heading), rangeOverNodeContents(secondItem)],
      container,
      plainText: "External signals\ntwo",
    });

    expect(payload?.html).toBe(
      '<div data-rei-content="1"><h2 class="tiptap-heading">External signals</h2><ul><li><p>two</p></li></ul></div>',
    );
  });

  it("falls back to textContent when plainText is empty", () => {
    const { container } = setup();
    const heading = document.querySelector("h2");
    if (!heading) throw new Error("heading not found");

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(heading)],
      container,
      plainText: "",
    });

    expect(payload?.text).toBe("External signals");
  });

  it("scrubs buttons, aria-hidden, and copy-ignored chrome from the payload", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML(
      "beforeend",
      '<pre><code>const x = 1;</code><button>copy</button><span aria-hidden="true">chrome</span><span data-rei-copy-ignore>JavaScript</span></pre>',
    );

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "",
    });

    expect(payload?.html).toContain("const x = 1;");
    expect(payload?.html).not.toContain("<button>");
    expect(payload?.html).not.toContain("chrome");
    expect(payload?.html).not.toContain("JavaScript");
  });

  it("keeps hidden canonical file elements while scrubbing the visible card", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML(
      "beforeend",
      '<div><file hidden data-id="f1" data-title="report.pdf" data-size="1024"></file><div data-rei-copy-ignore>report.pdf 1 KB</div></div>',
    );

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "",
    });

    expect(payload?.html).toContain('<file hidden="" data-id="f1" data-title="report.pdf"');
    expect(payload?.html).not.toContain("1 KB");
  });

  it("stamps start on partially-copied ordered lists", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML(
      "beforeend",
      "<ol><li><p>alpha</p></li><li><p>beta</p></li><li><p>gamma</p></li></ol>",
    );
    const [, secondItem, thirdItem] = Array.from(editor.querySelectorAll("ol > li"));
    if (!(secondItem && thirdItem)) throw new Error("list items not found");
    const range = document.createRange();
    range.setStartBefore(secondItem);
    range.setEndAfter(thirdItem);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "" });

    expect(payload?.html).toContain('<ol start="2"><li><p>beta</p></li><li><p>gamma</p></li></ol>');
  });

  it("stamps start for selections inside a single ordered-list item", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML(
      "beforeend",
      '<ol start="5"><li><p>alpha</p></li><li><p>beta</p></li></ol>',
    );
    const items = editor.querySelectorAll("ol > li");
    const betaText = items.item(1)?.querySelector("p")?.firstChild;
    if (!betaText) throw new Error("list text not found");
    const range = document.createRange();
    range.setStart(betaText, 0);
    range.setEnd(betaText, 4);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "" });

    expect(payload?.html).toContain('<ol start="6"><li><p>beta</p></li></ol>');
  });
});

describe("handleCanonicalCopy", () => {
  const makeCopyEvent = () => {
    const setData = vi.fn();
    const preventDefault = vi.fn();
    const event = { clipboardData: { setData }, preventDefault } as unknown as ClipboardEvent;
    return { event, setData, preventDefault };
  };

  it("writes both flavors and prevents native serialization", () => {
    const { container, editor } = setup();
    const selection = document.getSelection();
    if (!selection) throw new Error("no selection");
    selection.removeAllRanges();
    selection.addRange(rangeOverNodeContents(editor));

    const { event, setData, preventDefault } = makeCopyEvent();
    expect(handleCanonicalCopy(event, container)).toBe(true);

    expect(preventDefault).toHaveBeenCalledOnce();
    expect(setData).toHaveBeenCalledWith(
      "text/html",
      expect.stringContaining('data-rei-content="1"'),
    );
    expect(setData).toHaveBeenCalledWith("text/plain", expect.any(String));
  });

  it("does nothing when the selection is outside the container", () => {
    const { container } = setup();
    const outside = document.querySelector("#outside");
    if (!outside) throw new Error("outside node not found");
    const selection = document.getSelection();
    if (!selection) throw new Error("no selection");
    selection.removeAllRanges();
    selection.addRange(rangeOverNodeContents(outside));

    const { event, setData, preventDefault } = makeCopyEvent();
    expect(handleCanonicalCopy(event, container)).toBe(false);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(setData).not.toHaveBeenCalled();
  });
});
