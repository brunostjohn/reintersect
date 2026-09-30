const TABLE_CHROME_SELECTOR = "[data-table-chrome], .column-resize-handle";

const TABLE_CONTEXT_TAGS = new Set(["TABLE", "THEAD", "TBODY", "TFOOT", "TR", "TH", "TD"]);

export const isSingleCellContext = (ancestor: Element, commonElement: Element | null) =>
  TABLE_CONTEXT_TAGS.has(ancestor.tagName) && Boolean(commonElement?.closest("td, th"));

export const canonicalizeTables = (root: HTMLElement) => {
  for (const chrome of Array.from(root.querySelectorAll(TABLE_CHROME_SELECTOR))) {
    chrome.remove();
  }

  for (const wrapper of Array.from(root.querySelectorAll(".tableWrapper"))) {
    wrapper.replaceWith(...Array.from(wrapper.childNodes));
  }
};

export const tableRowText = (row: Element, serialize: (node: Node) => string) =>
  `${Array.from(row.children, (cell) =>
    serialize(cell)
      .replace(/\s*\n\s*/g, " ")
      .trim(),
  ).join("\t")}\n`;
