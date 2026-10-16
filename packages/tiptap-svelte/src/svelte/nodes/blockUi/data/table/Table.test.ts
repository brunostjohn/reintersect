// @vitest-environment jsdom

import type { TableAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import TableHarness from "./TableHarness.test.svelte";

vi.mock("#svelte/nodes/blockUi/interactive/button/ConfirmDialog.svelte", () => ({
  default: vi.fn(),
}));

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

type Row = TableAttrs["rows"][number];

const table = (rows: ReadonlyArray<Row>, pageSize?: TableAttrs["pageSize"]): TableAttrs => ({
  label: "Incidents",
  columns: [
    { key: "title", label: "Incident", kind: "text", sortable: true },
    { key: "minutes", label: "Minutes", kind: "number", sortable: true },
  ],
  rows,
  pageSize,
});

const row = (index: number, extra: Partial<Row> = {}): Row => ({
  key: `row_${index}`,
  cells: { title: `Incident ${index}`, minutes: (index * 7) % 30 },
  ...extra,
});

const mountTable = (attrs: TableAttrs, mode?: "interactive" | "static") => {
  const target = document.createElement("div");

  document.body.append(target);
  mounted.push(mount(TableHarness, { target, props: { attrs, mode } }));
  flushSync();

  return target;
};

const tableWidth = (width: number) =>
  vi
    .spyOn(Element.prototype, "getBoundingClientRect")
    .mockImplementation(() => DOMRect.fromRect({ width, height: 100 }));

const firstColumn = (target: HTMLElement) =>
  Array.from(target.querySelectorAll("tbody tr")).map(
    (tableRow) => tableRow.querySelector("td")?.textContent?.trim() ?? "",
  );

const click = (element: Element | null) => {
  if (element instanceof HTMLElement) element.click();
  flushSync();
};

describe("Table", () => {
  it("sorts by a column and cycles back to the authored order", () => {
    const target = mountTable(table([row(1), row(2), row(3)]));
    const sortMinutes = target.querySelector('button[aria-label="Sort by Minutes"]');

    expect(firstColumn(target)).toEqual(["Incident 1", "Incident 2", "Incident 3"]);

    click(sortMinutes);
    expect(firstColumn(target)).toEqual(["Incident 1", "Incident 2", "Incident 3"]);
    expect(target.querySelectorAll('th[aria-sort="ascending"]')).toHaveLength(1);

    click(sortMinutes);
    expect(firstColumn(target)).toEqual(["Incident 3", "Incident 2", "Incident 1"]);
    expect(target.querySelectorAll('th[aria-sort="descending"]')).toHaveLength(1);

    click(sortMinutes);
    expect(firstColumn(target)).toEqual(["Incident 1", "Incident 2", "Incident 3"]);
  });

  it("pages through rows and returns to the first page after sorting", () => {
    const target = mountTable(
      table(
        Array.from({ length: 23 }, (_, index) => row(index + 1)),
        10,
      ),
    );
    const grid = target.querySelector('[data-table-layout="grid"]');
    const next = grid?.querySelector('button[aria-label="Next page"]') ?? null;

    expect(target.querySelectorAll("tbody tr")).toHaveLength(10);
    expect(grid?.textContent).toContain("Page 1 of 3");
    expect(grid?.textContent).toContain("23 rows");

    click(next);
    click(next);
    expect(firstColumn(target)).toEqual(["Incident 21", "Incident 22", "Incident 23"]);
    expect(next?.classList.contains("invisible")).toBe(true);
    expect(next?.hasAttribute("disabled")).toBe(false);
    expect(document.activeElement).toBe(grid?.querySelector('button[aria-label="Previous page"]'));

    click(target.querySelector('button[aria-label="Sort by Incident"]'));
    expect(grid?.textContent).toContain("Page 1 of 3");
  });

  it("caps stacked cards per page with their own pager", () => {
    const target = mountTable(
      table(
        Array.from({ length: 12 }, (_, index) => row(index + 1)),
        50,
      ),
    );
    const stacked = target.querySelector('[data-table-layout="stacked"]');
    const titles = () =>
      Array.from(stacked?.querySelectorAll("[data-table-card]") ?? [], (card) =>
        card.querySelector("[id]")?.textContent?.trim(),
      );

    expect(titles()).toEqual([
      "Incident 1",
      "Incident 2",
      "Incident 3",
      "Incident 4",
      "Incident 5",
    ]);
    expect(stacked?.textContent).toContain("Page 1 of 3");
    expect(target.querySelectorAll("tbody tr")).toHaveLength(12);

    click(stacked?.querySelector('button[aria-label="Next page"]') ?? null);
    expect(titles()).toEqual([
      "Incident 6",
      "Incident 7",
      "Incident 8",
      "Incident 9",
      "Incident 10",
    ]);
    expect(target.querySelectorAll("tbody tr")).toHaveLength(12);
  });

  it("explains an empty table outside the scroller and hides the pager", () => {
    const target = mountTable(table([]));
    const empty = Array.from(target.querySelectorAll("p")).find((paragraph) =>
      paragraph.textContent?.includes("No rows to show."),
    );

    expect(empty).toBeDefined();
    expect(empty?.closest("[data-scroller]")).toBeNull();
    expect(target.querySelector("[data-table-card]")).toBeNull();
    expect(target.querySelector("nav")).toBeNull();
  });

  it("stacks each row into a card with the first column as its title", () => {
    const target = mountTable(table([row(1), row(2)]), "interactive");
    const cards = target.querySelectorAll("[data-table-card]");

    expect(cards).toHaveLength(2);
    expect(cards[0]?.textContent).toContain("Incident 1");
    expect(cards[0]?.querySelector("dt")?.textContent).toContain("Minutes");
    expect(cards[0]?.querySelector("dd")?.textContent).toContain("7");
  });

  it("shares one sort state between the grid headers and the stacked Sort menu", () => {
    const target = mountTable(table([row(1), row(2), row(3)]));
    const trigger = target.querySelector("[data-table-sort]");

    expect(trigger?.textContent).toContain("Sort");
    expect(trigger?.hasAttribute("aria-label")).toBe(false);

    click(target.querySelector('button[aria-label="Sort by Minutes"]'));
    expect(trigger?.getAttribute("aria-label")).toBe("Sorted by Minutes, ascending");

    click(target.querySelector('button[aria-label="Sort by Minutes"]'));
    expect(trigger?.getAttribute("aria-label")).toBe("Sorted by Minutes, descending");
    expect(
      Array.from(target.querySelectorAll("[data-table-card]"), (card) =>
        card.querySelector("[id]")?.textContent?.trim(),
      ),
    ).toEqual(["Incident 3", "Incident 2", "Incident 1"]);
  });

  it("keeps the scroller out of the tab order while nothing overflows", () => {
    const target = mountTable(table([row(1)]));

    expect(target.querySelector("[data-scroller]")?.hasAttribute("tabindex")).toBe(false);
  });

  it("shows row menus only when the block can be acted on", () => {
    const menu = [{ itemType: "link" as const, label: "Open", href: "https://status.example.com" }];
    const rows = [row(1, { menu })];

    expect(
      mountTable(table(rows), "interactive").querySelector('[aria-label="Actions for Incident 1"]'),
    ).not.toBeNull();
    expect(
      mountTable(table(rows), "static").querySelector('[aria-label="Actions for Incident 1"]'),
    ).toBeNull();
    expect(
      mountTable(table(rows)).querySelector('[aria-label="Actions for Incident 1"]'),
    ).toBeNull();
  });

  it("links the first cell when a row has a link", () => {
    const target = mountTable(table([row(1, { href: "https://status.example.com/1" })]));
    const link = target.querySelector("tbody td a");

    expect(link?.getAttribute("href")).toBe("https://status.example.com/1");
    expect(link?.getAttribute("target")).toBe("_blank");
  });

  it("renders only the layout its measured width selects", () => {
    tableWidth(520);

    const wide = mountTable(table([row(1), row(2)]));

    expect(wide.querySelector('[data-table-layout="grid"]')).not.toBeNull();
    expect(wide.querySelector('[data-table-layout="stacked"]')).toBeNull();

    tableWidth(320);

    const narrow = mountTable(table([row(1), row(2)]));

    expect(narrow.querySelector('[data-table-layout="stacked"]')).not.toBeNull();
    expect(narrow.querySelector('[data-table-layout="grid"]')).toBeNull();
  });

  it("opens one shared menu for the row that asked", async () => {
    tableWidth(520);

    const menu = [{ itemType: "link" as const, label: "Open", href: "https://status.example.com" }];
    const target = mountTable(table([row(1, { menu }), row(2, { menu })]), "interactive");
    const second = target.querySelector<HTMLElement>('[aria-label="Actions for Incident 2"]');

    expect(target.querySelectorAll("[data-row-menu]")).toHaveLength(2);

    click(second);

    await vi.waitFor(() => expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1));
    expect(second?.getAttribute("aria-expanded")).toBe("true");
    expect(
      target.querySelector('[aria-label="Actions for Incident 1"]')?.getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("opens a row menu from the keyboard and returns focus to its row", async () => {
    tableWidth(520);

    const menu = [{ itemType: "link" as const, label: "Open", href: "https://status.example.com" }];
    const target = mountTable(table([row(1, { menu })]), "interactive");
    const trigger = target.querySelector<HTMLElement>('[aria-label="Actions for Incident 1"]');

    trigger?.focus();
    click(trigger);

    const content = await vi.waitFor(() => {
      const element = document.querySelector<HTMLElement>('[role="menu"]');

      expect(element).not.toBeNull();
      return element;
    });

    content?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

    await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});
