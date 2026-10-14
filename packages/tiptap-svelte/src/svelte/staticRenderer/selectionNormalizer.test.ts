// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { registerReadOnlyMentionSelection, selectTripleClickedBlock } from "./selectionNormalizer";

const setup = () => {
  const mentionHtml = `
    <span data-type="mention" data-id="u1" data-text="Ada" data-mention-type="person">
      <span class="avatar"><img alt="Ada profile" src="avatar.png"></span>
      <span class="label">Ada</span>
    </span>
  `;
  document.body.innerHTML = `
    <div id="container">
      <p id="paragraph">
        before
        ${mentionHtml}
        after
      </p>
    </div>
    <p id="outside">outside</p>
  `;
  const container = document.querySelector<HTMLElement>("#container");
  const paragraph = document.querySelector<HTMLElement>("#paragraph");
  const mention = document.querySelector<HTMLElement>('[data-type="mention"]');
  const labelText = document.querySelector(".label")?.firstChild;
  const beforeText = Array.from(paragraph?.childNodes ?? []).find(
    (node): node is Text => node instanceof Text && node.data.includes("before"),
  );
  const afterText = Array.from(paragraph?.childNodes ?? []).find(
    (node): node is Text => node instanceof Text && node.data.includes("after"),
  );
  const selection = document.getSelection();
  if (!(container && paragraph && mention && labelText && beforeText && afterText && selection)) {
    throw new Error("fixture failed to mount");
  }
  selection.removeAllRanges();
  return { afterText, beforeText, container, labelText, mention, paragraph, selection };
};

describe("read-only mention selection", () => {
  it("expands and marks a mention during selectionchange", () => {
    const { afterText, container, labelText, mention, selection } = setup();
    const unregister = registerReadOnlyMentionSelection(container);
    const range = document.createRange();
    range.setStart(labelText, 1);
    range.setEnd(afterText, afterText.data.indexOf("after") + 3);
    selection.addRange(range);

    document.dispatchEvent(new Event("selectionchange"));

    const repaired = selection.getRangeAt(0);
    expect(repaired.startContainer).toBe(mention.parentNode);
    expect(mention.getAttribute("data-rei-selected")).toBe("");

    selection.removeAllRanges();
    document.dispatchEvent(new Event("selectionchange"));
    expect(mention.hasAttribute("data-rei-selected")).toBe(false);
    unregister();
  });

  it("preserves a backwards drag direction while expanding into a mention", () => {
    const { afterText, container, labelText, mention, selection } = setup();
    const unregister = registerReadOnlyMentionSelection(container);
    const afterOffset = afterText.data.indexOf("after") + 3;
    selection.setBaseAndExtent(afterText, afterOffset, labelText, 1);

    document.dispatchEvent(new Event("selectionchange"));

    const repaired = selection.getRangeAt(0);
    expect(repaired.startContainer).toBe(mention.parentNode);
    expect(selection.anchorNode).toBe(afterText);
    expect(selection.anchorOffset).toBe(afterOffset);
    expect(selection.focusNode).toBe(mention.parentNode);
    expect(mention.getAttribute("data-rei-selected")).toBe("");
    unregister();
  });

  it("registers without reading the selection while nothing is selected", () => {
    const { container } = setup();
    const sibling = document.createElement("div");
    document.body.append(sibling);
    const unregisterSibling = registerReadOnlyMentionSelection(sibling);
    const getSelection = vi.spyOn(document, "getSelection");

    const unregister = registerReadOnlyMentionSelection(container);

    expect(getSelection).not.toHaveBeenCalled();
    getSelection.mockRestore();
    unregister();
    unregisterSibling();
  });

  it("expands a selection that was already active when its container registers", () => {
    const { afterText, container, labelText, mention, selection } = setup();
    const sibling = document.createElement("div");
    document.body.append(sibling);
    const unregisterSibling = registerReadOnlyMentionSelection(sibling);
    const range = document.createRange();
    range.setStart(labelText, 1);
    range.setEnd(afterText, afterText.data.indexOf("after") + 3);
    selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));

    expect(selection.getRangeAt(0).startContainer).toBe(labelText);

    const unregister = registerReadOnlyMentionSelection(container);

    expect(selection.getRangeAt(0).startContainer).toBe(mention.parentNode);
    expect(mention.getAttribute("data-rei-selected")).toBe("");
    selection.removeAllRanges();
    document.dispatchEvent(new Event("selectionchange"));
    unregister();
    unregisterSibling();
  });

  it("expands a selection that ends inside a reference block to the whole block", () => {
    document.body.innerHTML = `
      <div id="container">
        <p id="paragraph">before</p>
        <div data-type="referenceBlock" data-provider="linear" data-identifier="REI-123">
          <h3 id="title">Fix retries</h3>
          <p>Retries back off now.</p>
        </div>
        <p>after</p>
      </div>
    `;
    const container = document.querySelector<HTMLElement>("#container");
    const beforeText = document.querySelector("#paragraph")?.firstChild;
    const titleText = document.querySelector("#title")?.firstChild;
    const block = document.querySelector<HTMLElement>('[data-type="referenceBlock"]');
    const selection = document.getSelection();
    if (!(container && beforeText && titleText && block && selection)) {
      throw new Error("block fixture failed to mount");
    }
    selection.removeAllRanges();
    const unregister = registerReadOnlyMentionSelection(container);
    const range = document.createRange();
    range.setStart(beforeText, 2);
    range.setEnd(titleText, 3);
    selection.addRange(range);

    document.dispatchEvent(new Event("selectionchange"));

    const repaired = selection.getRangeAt(0);
    const blockIndex = Array.from(container.childNodes).indexOf(block);
    expect(repaired.endContainer).toBe(container);
    expect(repaired.endOffset).toBe(blockIndex + 1);
    expect(block.getAttribute("data-rei-selected")).toBe("");
    unregister();
  });

  it("replaces Chromium's clipped triple-click range with the full text block", () => {
    const { afterText, container, paragraph, selection } = setup();
    const clipped = document.createRange();
    clipped.setStart(afterText, 0);
    clipped.setEnd(afterText, afterText.textContent?.length ?? 0);
    selection.addRange(clipped);

    expect(
      selectTripleClickedBlock({
        container,
        selection,
        target: paragraph,
      }),
    ).toBe(true);

    const repaired = selection.getRangeAt(0);
    expect(repaired.startContainer).toBe(paragraph);
    expect(repaired.startOffset).toBe(0);
    expect(repaired.endContainer).toBe(paragraph);
    expect(repaired.endOffset).toBe(paragraph.childNodes.length);
    expect(selection.toString()).toContain("before");
    expect(selection.toString()).toContain("Ada");
    expect(selection.toString()).toContain("after");
  });

  it("does not alter a selection outside the rendered-content container", () => {
    const { container, selection } = setup();
    const outside = document.querySelector("#outside");
    if (!outside) throw new Error("outside fixture missing");
    const range = document.createRange();
    range.selectNodeContents(outside);
    selection.addRange(range);

    expect(
      selectTripleClickedBlock({
        container,
        selection,
        target: outside,
      }),
    ).toBe(false);
    expect(selection.toString()).toBe("outside");
  });

  it("repairs a triple-click selection from another document realm", () => {
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const foreignDocument = iframe.contentDocument;
    if (!foreignDocument) throw new Error("iframe document not found");
    foreignDocument.body.innerHTML =
      '<div id="container"><p id="paragraph">before <span data-type="mention">Ada</span> after</p></div>';
    const container = foreignDocument.querySelector<HTMLElement>("#container");
    const paragraph = foreignDocument.querySelector<HTMLElement>("#paragraph");
    const afterText = paragraph?.lastChild;
    const selection = foreignDocument.getSelection();
    const foreignWindow = foreignDocument.defaultView;
    if (
      !(
        container &&
        paragraph &&
        foreignWindow &&
        afterText instanceof foreignWindow.Text &&
        selection
      )
    ) {
      throw new Error("foreign document fixture not found");
    }
    const clipped = foreignDocument.createRange();
    clipped.selectNodeContents(afterText);
    selection.removeAllRanges();
    selection.addRange(clipped);

    expect(
      selectTripleClickedBlock({
        container,
        selection,
        target: paragraph,
      }),
    ).toBe(true);
    expect(selection.toString()).toContain("before");
    expect(selection.toString()).toContain("Ada");
    iframe.remove();
  });
});
