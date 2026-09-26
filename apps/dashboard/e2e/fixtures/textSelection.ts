import { expect, type Locator, type Page } from "@playwright/test";

const TEXT_ANCHOR_HIGHLIGHT = "rei-text-anchor";

const DRAG_STEPS = 12;

interface SelectTextInOptions {
  page: Page;
  locator: Locator;
  text: string;
}

interface TextRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SelectionEdges {
  start: { x: number; y: number };
  end: { x: number; y: number };
  rect: TextRect;
}

const measureTextSpan = (locator: Locator, text: string) =>
  locator.evaluate((element, wanted): SelectionEdges => {
    const collect = (node: Node): Text[] =>
      node instanceof Text ? [node] : [...node.childNodes].flatMap(collect);
    const nodes = collect(element);
    const joined = nodes.map((node) => node.data).join("");
    const start = joined.indexOf(wanted);
    if (start === -1) throw new Error(`"${wanted}" is not in the element's text`);

    const nodeStarts = nodes.map((_, index) =>
      nodes.slice(0, index).reduce((total, node) => total + node.length, 0),
    );
    const locate = (offset: number) => {
      const index = nodes.findIndex(
        (node, candidate) => offset < (nodeStarts[candidate] ?? 0) + node.length,
      );
      const node = nodes[index];
      if (!node) throw new Error(`Offset ${offset} is past the element's text`);

      return { node, offset: offset - (nodeStarts[index] ?? 0) };
    };
    const charRect = (offset: number) => {
      const { node, offset: local } = locate(offset);
      const range = document.createRange();
      range.setStart(node, local);
      range.setEnd(node, local + 1);

      return range.getBoundingClientRect();
    };

    const first = charRect(start);
    const last = charRect(start + wanted.length - 1);
    const from = locate(start);
    const to = locate(start + wanted.length - 1);
    const span = document.createRange();
    span.setStart(from.node, from.offset);
    span.setEnd(to.node, to.offset + 1);
    const rect = span.getBoundingClientRect();

    return {
      start: { x: first.left + 1, y: first.top + first.height / 2 },
      end: { x: last.right - 1, y: last.top + last.height / 2 },
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    };
  }, text);

export const selectTextIn = async ({ page, locator, text }: SelectTextInOptions) => {
  await locator.scrollIntoViewIfNeeded();
  const { start, end, rect } = await measureTextSpan(locator, text);

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: DRAG_STEPS });
  await page.mouse.up();

  await expect
    .poll(() => page.evaluate(() => document.getSelection()?.toString() ?? ""))
    .toBe(text);

  return rect;
};

interface HighlightInOptions {
  page: Page;
  locator: Locator;
}

const readHighlightInside = (locator: Locator) =>
  locator.evaluate((element, name) => {
    const highlight = CSS.highlights.get(name);
    const range = [...(highlight ?? [])].find(
      (candidate) =>
        candidate instanceof Range && element.contains(candidate.commonAncestorContainer),
    );
    if (!(range instanceof Range)) return null;

    const rect = range.getBoundingClientRect();

    return {
      text: range.toString(),
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  }, TEXT_ANCHOR_HIGHLIGHT);

export const highlightedTextIn = async ({ locator }: Pick<HighlightInOptions, "locator">) =>
  (await readHighlightInside(locator))?.text ?? null;

export const clickTextHighlightIn = async ({ page, locator }: HighlightInOptions) => {
  await expect.poll(() => highlightedTextIn({ locator })).not.toBeNull();
  const highlight = await readHighlightInside(locator);
  if (!highlight) throw new Error("The element has no text reaction highlight");

  await page.mouse.click(highlight.x, highlight.y);

  return highlight.text;
};
