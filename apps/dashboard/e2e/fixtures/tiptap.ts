import { expect, type Locator } from "@playwright/test";

interface FillEditorOptions {
  locator: Locator;
  text: string;
  validate?: boolean;
}

export const fillEditor = async ({ locator, text, validate = true }: FillEditorOptions) => {
  const editor = locator.getByRole("textbox");
  await expect(editor).toBeVisible();
  await expect(editor).toBeEditable();
  await editor.click();
  await editor.pressSequentially(text);

  if (validate) {
    await expect(editor).toContainText(text);
  }
};

export const doubleClickFirstEditorWord = async (editor: Locator) => {
  const point = await editor.evaluate((element) => {
    const textNode = element.querySelector("p")?.firstChild;
    if (!(textNode instanceof Text)) throw new Error("Editor paragraph has no text node");

    const range = document.createRange();
    const firstSpace = textNode.data.indexOf(" ");
    const wordEnd = firstSpace === -1 ? textNode.length : firstSpace;
    range.setStart(textNode, 0);
    range.setEnd(textNode, wordEnd);
    const rect = range.getBoundingClientRect();
    const editorRect = element.getBoundingClientRect();

    return {
      x: rect.left - editorRect.left + rect.width / 2,
      y: rect.top - editorRect.top + rect.height / 2,
    };
  });

  await editor.dblclick({ position: point });
  await expect
    .poll(() =>
      editor.evaluate((element) => {
        const selection = document.getSelection();

        return (
          selection !== null &&
          selection.toString().length > 0 &&
          element.contains(selection.anchorNode) &&
          element.contains(selection.focusNode)
        );
      }),
    )
    .toBe(true);
};

export const expectFloatingMenuInView = async (menu: Locator) => {
  await expect(menu).toBeVisible();
  await expect
    .poll(() =>
      menu.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const dialog = element.closest<HTMLElement>('[role="dialog"]');
        const mainContent = dialog ? null : document.getElementById("main-content");
        const boundary = mainContent?.getBoundingClientRect();
        const boundaryRect = boundary ?? {
          bottom: window.innerHeight,
          left: 0,
          right: window.innerWidth,
          top: 0,
        };
        const inset = Math.min(4, rect.width / 4, rect.height / 4);
        const points = [
          [rect.left + inset, rect.top + rect.height / 2],
          [rect.right - inset, rect.top + rect.height / 2],
          [rect.left + rect.width / 2, rect.top + inset],
          [rect.left + rect.width / 2, rect.bottom - inset],
        ];

        return {
          fullyInBounds:
            rect.left >= boundaryRect.left &&
            rect.top >= boundaryRect.top &&
            rect.right <= boundaryRect.right &&
            rect.bottom <= boundaryRect.bottom,
          topmost: points.every(([x = 0, y = 0]) => {
            const hit = document.elementFromPoint(x, y);

            return hit !== null && element.contains(hit);
          }),
        };
      }),
    )
    .toEqual({ fullyInBounds: true, topmost: true });
};
