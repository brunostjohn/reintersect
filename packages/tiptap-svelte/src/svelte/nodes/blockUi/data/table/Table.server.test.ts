import type { TableAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import { TABLE_STACK_BELOW_PX } from "@reintersect/tiptap/isomorphic/blockUiView";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import TableHarness from "./TableHarness.test.svelte";

const MENU = [
  { itemType: "link", label: "Open", href: "https://status.example.com" },
] as const satisfies NonNullable<TableAttrs["rows"][number]["menu"]>;

const TABLE: TableAttrs = {
  label: "Open incidents",
  columns: [
    { key: "title", label: "Incident", kind: "text" },
    { key: "owner", label: "Owner", kind: "text" },
    { key: "cost", label: "Cost", kind: "number", format: "currency", currency: "USD" },
  ],
  rows: [
    { key: "a", cells: { title: "Checkout times out", owner: "Ada", cost: 1250 }, menu: MENU },
    { key: "b", cells: { title: "Webhooks pile up", cost: 18_402_000 }, menu: MENU },
  ],
};

const html = (attrs: TableAttrs) =>
  render(TableHarness, { props: { attrs, mode: "interactive" } }).body.replace(
    /<!--[\s\S]*?-->/gu,
    "",
  );

const LINKED: TableAttrs = {
  label: "Runbooks",
  columns: [
    { key: "title", label: "Incident", kind: "text" },
    { key: "runbook", label: "Runbook", kind: "link" },
    { key: "minutes", label: "Minutes", kind: "number" },
  ],
  rows: [
    {
      key: "a",
      href: "https://status.example.com/a",
      cells: {
        title: "Checkout times out",
        runbook: { label: "Fix", href: "https://runbooks.example.com/a" },
        minutes: 12,
      },
    },
  ],
};

const titleLinkOf = (layout: string) =>
  layout.match(/<a\b(?:[^>"]|"[^"]*")*data-title-link(?:[^>"]|"[^"]*")*>[\s\S]*?<\/a>/u)?.[0] ?? "";

const stackedOf = (body: string) =>
  body.slice(body.indexOf('data-table-layout="stacked"'), body.indexOf('data-table-layout="grid"'));

describe("Table layouts", () => {
  it("stacks into cards below the table's own breakpoint, by container query", () => {
    const body = html(TABLE);

    expect(body).toContain("@container/table");
    expect(body).toMatch(
      new RegExp(
        `class="[^"]*@\\[${TABLE_STACK_BELOW_PX}px\\]/table:hidden[^"]*" data-table-layout="stacked"`,
        "u",
      ),
    );
    expect(body).toMatch(
      new RegExp(
        `class="[^"]*hidden[^"]*@\\[${TABLE_STACK_BELOW_PX}px\\]/table:flex[^"]*" data-table-layout="grid"`,
        "u",
      ),
    );
    expect(stackedOf(body).match(/data-table-card/gu)).toHaveLength(2);
  });

  it("never scrolls the stacked cards sideways", () => {
    const stacked = stackedOf(html(TABLE));

    expect(stacked).not.toMatch(/overflow-(?:auto|scroll|x-auto|x-scroll)/u);
    expect(stacked).not.toContain("data-scroller");
    expect(stacked).not.toContain("<table");
  });

  it("puts the row menu at each card's top-right, beside the title", () => {
    const stacked = stackedOf(html(TABLE));
    const card = stacked.slice(stacked.indexOf("data-table-card"));

    expect(card.indexOf("Checkout times out")).toBeLessThan(card.indexOf("data-card-menu"));
    expect(card.indexOf("data-card-menu")).toBeLessThan(card.indexOf("<dl"));
    expect(card).toContain('aria-label="Actions for Checkout times out"');
  });

  it("omits empty cells from a card and formats number cells from the column", () => {
    const stacked = stackedOf(html(TABLE));
    const second = stacked.slice(stacked.lastIndexOf("data-table-card"));

    expect(second).not.toContain(">Owner<");
    expect(second).toContain(">$18.4M<");
    expect(second).toContain('title="$18,402,000.00"');
  });

  it("aligns numbers to the end and every cell to the top in the grid", () => {
    const grid = html(TABLE).slice(html(TABLE).indexOf('data-table-layout="grid"'));

    expect(grid).toContain("text-end");
    expect(grid).toContain("align-top");
    expect(grid).not.toContain("text-center");
    expect(grid).toContain("ring-inset");
  });

  it("offers one Sort menu above the cards when a column is sortable", () => {
    const sortable: TableAttrs = {
      ...TABLE,
      columns: [
        { key: "title", label: "Incident", kind: "text", sortable: true },
        ...TABLE.columns.slice(1),
      ],
    };
    const stacked = stackedOf(html(sortable));

    expect(stacked.match(/data-table-sort/gu)).toHaveLength(1);
    expect(stacked).toContain(">Sort<");
    expect(stacked.indexOf("data-table-sort")).toBeLessThan(stacked.indexOf("data-table-card"));
  });

  it("hides the Sort menu when nothing is sortable", () => {
    expect(html(TABLE)).not.toContain("data-table-sort");
  });

  it("fades a wide table's clipped edge with opacity only, and paints no fade that never overflows", () => {
    const grid = html(TABLE).slice(html(TABLE).indexOf('data-table-layout="grid"'));
    const fades = grid.match(/<span[^>]*data-edge-fade="(?:start|end)"[^>]*>/gu) ?? [];

    expect(grid).toContain("data-overflow-scroller");
    expect(fades).toHaveLength(2);
    for (const fade of fades) {
      expect(fade).toContain("pointer-events-none");
      expect(fade).toContain("opacity-0");
      expect(fade).not.toContain("transition-opacity");
      expect(fade).not.toContain("opacity-100");
    }
    expect(grid).not.toContain("mask-image");
    expect(
      grid.match(/<section\b(?:[^>"]|"[^"]*")*data-scroller(?:[^>"]|"[^"]*")*>/u)?.[0],
    ).not.toContain("tabindex");
  });

  it("shows at most five cards per stacked page with its own pager", () => {
    const rows = Array.from({ length: 12 }, (_, index) => ({
      key: `r${index}`,
      cells: { title: `Incident ${index + 1}`, owner: "Ada", cost: index },
    }));
    const body = html({ ...TABLE, pageSize: 50, rows });
    const stacked = stackedOf(body);
    const grid = body.slice(body.indexOf('data-table-layout="grid"'));

    expect(stacked.match(/data-table-card/gu)).toHaveLength(5);
    expect(stacked).toContain("Page 1 of 3");
    expect(grid.match(/<tr\b/gu)).toHaveLength(13);
    expect(grid).not.toContain("Page 1 of");
  });

  it("lets card fields sit beside their labels once the card is wide enough", () => {
    const stacked = stackedOf(html(TABLE));

    expect(stacked).toContain('data-list-density="compact"');
    expect(stacked).toContain(
      "@[240px]/list:grid-cols-[fit-content(var(--list-label-max))_minmax(0,1fr)]",
    );
    expect(stacked).not.toContain("@[320px]/list:grid-cols-");
  });

  it("links only the title cell, keeping chips and link cells as separate targets", () => {
    const body = html(LINKED);
    const grid = body.slice(body.indexOf('data-table-layout="grid"'));
    const stacked = stackedOf(body);

    for (const layout of [grid, stacked]) {
      const titleLink = titleLinkOf(layout);

      expect(layout.match(/data-title-link/gu)).toHaveLength(1);
      expect(titleLink).toContain('href="https://status.example.com/a"');
      expect(titleLink).toContain("Checkout times out");
      expect(titleLink).not.toContain("runbooks.example.com");
      expect(layout).toContain('href="https://runbooks.example.com/a"');
      expect(layout).not.toContain("data-row-link");
      expect(layout).not.toContain("z-10");
      expect(layout).not.toContain("::after");
    }
  });

  it("falls back to the first non-empty cell when the title is empty", () => {
    const body = html({
      ...LINKED,
      rows: [{ key: "b", href: "https://status.example.com/b", cells: { minutes: 42 } }],
    });

    for (const layout of [body.slice(body.indexOf('data-table-layout="grid"')), stackedOf(body)]) {
      const titleLink = titleLinkOf(layout);

      expect(titleLink).toContain('href="https://status.example.com/b"');
      expect(titleLink).toContain(">42<");
    }
  });

  it("falls back to a 24px open link at the row's end when every cell is empty", () => {
    const body = html({
      ...LINKED,
      rows: [{ key: "c", href: "https://status.example.com/c", cells: {} }],
    });

    for (const layout of [body.slice(body.indexOf('data-table-layout="grid"')), stackedOf(body)]) {
      const iconLink = titleLinkOf(layout);

      expect(iconLink).toContain('data-title-link="icon"');
      expect(iconLink).toContain('aria-label="Open in new tab"');
      expect(iconLink).toContain("size-6");
      expect(iconLink).toContain('href="https://status.example.com/c"');
    }
  });
});
