// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { getTableExtensions } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { Data } from "effect";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import TableBarToolbar from "./TableBarToolbar.svelte";
import { doc, PLAIN_TABLE } from "./tableStoryFixtures.ts";

vi.mock("@reintersect/ui", async () => {
  const { default: Primitive } = await import(
    "#svelte/nodes/externalReference/Primitive.test.svelte"
  );
  const { default: Item } = await import("#svelte/nodes/referenceBlock/MenuItemStub.test.svelte");
  const { default: Root } = await import("#svelte/nodes/table/TableMenuRootStub.test.svelte");

  return {
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    mergeProps: (...props: Array<Record<string, unknown>>) => Object.assign({}, ...props),
    COMPACT_MENU_CONTENT_CLASS: "",
    Separator: Primitive,
    Tooltip: { Root: Primitive, Trigger: Primitive, Content: Primitive },
    Dropdown: { Root, Trigger: Primitive, Content: Primitive, Item, Separator: Primitive },
  };
});

const editors: Editor[] = [];
const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
  document.body.replaceChildren();
});

const createEditor = (content: JSONContent) => {
  const editor = new Editor({
    content,
    element: document.createElement("div"),
    extensions: [StarterKit, ...getTableExtensions()],
  });

  editors.push(editor);
  editor.chain().focus().setTextSelection(4).run();

  return editor;
};

const status = (overrides: { canGrowColumns?: boolean; canGrowRows?: boolean } = {}) =>
  Data.struct({
    pos: 0,
    editable: true,
    textRange: false,
    headerRow: true,
    canGrowColumns: overrides.canGrowColumns ?? true,
    canGrowRows: overrides.canGrowRows ?? true,
    canMerge: false,
    canSplit: false,
  });

const renderToolbar = (props: { editor: Editor; status: ReturnType<typeof status> }) => {
  const component = mount(TableBarToolbar, { props, target: document.body });

  mounted.push(component);
  flushSync();
};

const control = (label: string) =>
  document.querySelector<HTMLButtonElement>(`[data-table-bar-control][aria-label="${label}"]`);

const menuItem = (label: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
    (item) => item.textContent?.trim() === label,
  );

describe("TableBarToolbar", () => {
  it("renders every table control with an accessible name", () => {
    renderToolbar({ editor: createEditor(doc(PLAIN_TABLE)), status: status() });

    const toolbar = document.querySelector('[role="toolbar"]');

    expect(toolbar?.getAttribute("aria-label")).toBe("Table options");
    expect(control("Row")).not.toBeNull();
    expect(control("Column")).not.toBeNull();
    expect(control("Header row")?.getAttribute("aria-pressed")).toBe("true");
    expect(control("Merge cells")?.getAttribute("aria-disabled")).toBe("true");
    expect(control("Split cell")?.getAttribute("aria-disabled")).toBe("true");
    expect(control("Delete table")).not.toBeNull();
    expect(menuItem("Insert row above")?.disabled).toBe(false);
    expect(menuItem("Delete column")?.disabled).toBe(false);
  });

  it("disables inserts at the size limit and says why", () => {
    renderToolbar({
      editor: createEditor(doc(PLAIN_TABLE)),
      status: status({ canGrowColumns: false }),
    });

    expect(menuItem("Insert column left")?.disabled).toBe(true);
    expect(menuItem("Insert column right")?.disabled).toBe(true);
    expect(menuItem("Insert row below")?.disabled).toBe(false);
    expect(menuItem("Delete column")?.disabled).toBe(false);
    expect(document.body.textContent).toContain("Tables hold up to 200 rows and 20 columns");
  });

  it("toggles the header row through the editor", () => {
    const editor = createEditor(doc(PLAIN_TABLE));
    const firstRowTypes = () => {
      const table: JSONContent | undefined = editor.getJSON().content?.[0];

      return table?.content?.[0]?.content?.map((cell) => cell.type);
    };

    renderToolbar({ editor, status: status() });
    expect(firstRowTypes()).toEqual(["tableHeader", "tableHeader", "tableHeader", "tableHeader"]);

    control("Header row")?.click();

    expect(firstRowTypes()).toEqual(["tableCell", "tableCell", "tableCell", "tableCell"]);
  });

  it("ignores merge while the selection cannot merge", () => {
    const editor = createEditor(doc(PLAIN_TABLE));
    const merge = vi.spyOn(editor, "chain");

    renderToolbar({ editor, status: status() });
    control("Merge cells")?.click();

    expect(merge).not.toHaveBeenCalled();
  });
});
