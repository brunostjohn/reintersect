import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { BLOCK_PX, estimateBlockTree } from "./blockTreeEstimate";

const CHROME = BLOCK_PX.margin + BLOCK_PX.frame;

const text = (value: string) => ({ type: "text", text: value });

const line = (value: string) => ({ type: "uiText", content: [text(value)] });

const block = (...content: ReadonlyArray<unknown>) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Block" },
  content,
});

const button = (label: string) => ({ type: "uiButton", attrs: { label } });

const DEPLOY = block(
  {
    type: "uiHeader",
    content: [
      { type: "uiHeaderLeading", content: [{ type: "uiIcon", attrs: { name: "rocket" } }] },
      { type: "uiHeaderTitle", content: [text("Deploy web v2.4.0")] },
      {
        type: "uiHeaderTrailing",
        content: [{ type: "uiStatus", attrs: { state: "running", label: "Canary" } }],
      },
    ],
  },
  {
    type: "uiFacts",
    content: [
      { type: "uiFact", attrs: { label: "Environment" }, content: [text("Production")] },
      { type: "uiFact", attrs: { label: "Commit" }, content: [text("4f1c2e9")] },
    ],
  },
  line("Canary has been healthy for 30 minutes. Promote when ready."),
  {
    type: "uiActions",
    content: [button("Promote"), button("Roll back"), button("Open"), button("Copy")],
  },
  { type: "uiFooter", content: [line("Started by Ada Lovelace")] },
);

const table = (rows: number) =>
  block({
    type: "uiTable",
    attrs: {
      label: "Builds",
      columns: [{ key: "name", label: "Name", kind: "text" }],
      rows: Array.from({ length: rows }, (_, index) => ({ key: `r${index}`, cells: {} })),
    },
  });

const image = (attrs: Record<string, unknown>) =>
  block({ type: "uiImage", attrs: { assetId: "asset_1", alt: "Graph", ...attrs } });

describe("estimateBlockTree", () => {
  it("prices the deploy summary within a few pixels of its measured 333px share of the row", () => {
    const height = Option.getOrThrow(estimateBlockTree(DEPLOY));

    expect(Math.abs(height - 333)).toBeLessThanOrEqual(8);
  });

  it("prices one table page plus the pager, however long the table", () => {
    const ten = Option.getOrThrow(estimateBlockTree(table(10)));
    const many = Option.getOrThrow(estimateBlockTree(table(42)));

    expect(ten).toBe(CHROME + BLOCK_PX.tableRow * 11);
    expect(many).toBe(ten + BLOCK_PX.tablePager);
  });

  it("reserves an image from its fixed aspect, or from the natural size stored with it", () => {
    const wide = Option.getOrThrow(estimateBlockTree(image({ aspect: "16:9", size: "md" })));
    const square = Option.getOrThrow(
      estimateBlockTree(image({ aspect: "auto", size: "md", width: 900, height: 900 })),
    );

    expect(wide).toBe(CHROME + 216);
    expect(square).toBe(CHROME + 384);
  });

  it("adds the audience slot the viewer passes and skips the ones they don't", () => {
    const tree = block(line("Plan"), { type: "uiAudienceSlot", attrs: { slot: "admins" } });
    const without = Option.getOrThrow(estimateBlockTree(tree));
    const withSlot = Option.getOrThrow(
      estimateBlockTree(tree, [{ slot: "admins", tree: block(line("Roll back at 2%")) }]),
    );

    expect(without).toBe(CHROME + BLOCK_PX.bodyLine);
    expect(withSlot).toBe(without + BLOCK_PX.flowGap + BLOCK_PX.bodyLine);
  });

  it("gives up on a tree it cannot read", () => {
    expect(estimateBlockTree({ type: 3 })).toEqual(Option.none());
  });
});
