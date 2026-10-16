import type { ActionTable, BlockTree, TreeNode } from "@reintersect/sdk/testing";
import { describe, expect, it } from "@effect/vitest";
import { checkTree, TREE_LIMITS } from "@reintersect/sdk/testing";
import { Array, Effect, Schema } from "effect";
import { blockTreeIssues } from "#components/__tests__/blockValidator";

const CATALOG_MODULE = "@reintersect/tiptap/isomorphic/blockUi";

const CatalogLimitsSchema = Schema.Struct({
  BLOCK_UI_LIMITS: Schema.Record({ key: Schema.String, value: Schema.Number }),
  BLOCK_UI_SUMMARY_MAX_LENGTH: Schema.Number,
});

const ACTIONS: ActionTable = { a0: { name: "go" } };

interface LimitCase {
  readonly name: string;
  readonly tree: BlockTree;
  readonly valid: boolean;
}

const text = (value: string): TreeNode => ({ type: "text", text: value });

const node = (
  type: string,
  attrs?: Readonly<Record<string, unknown>>,
  content?: ReadonlyArray<TreeNode>,
): TreeNode => ({
  type,
  ...(attrs === undefined ? {} : { attrs }),
  ...(content === undefined ? {} : { content }),
});

const line = (value: string) => node("uiText", undefined, [text(value)]);

const block = (content: ReadonlyArray<TreeNode>, summary = "Limits"): BlockTree => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary },
  content,
});

const lines = (count: number, value = "x") => Array.makeBy(count, () => line(value));

const paragraph = (value: string) => node("paragraph", undefined, [text(value)]);

const bulletList = (content: ReadonlyArray<TreeNode>) =>
  node("bulletList", undefined, [node("listItem", undefined, [paragraph("Item"), ...content])]);

const deepestList = node("bulletList", undefined, [
  node("listItem", undefined, [node("paragraph", undefined, [text("Deepest"), node("hardBreak")])]),
]);

const deepProse = () =>
  node("uiProse", undefined, [node("blockquote", undefined, [bulletList([deepestList])])]);

const prose = (length: number) =>
  node("uiProse", undefined, [node("paragraph", undefined, [text("x".repeat(length))])]);

const actions = (count: number) =>
  node(
    "uiActions",
    undefined,
    Array.makeBy(count, (index) =>
      node("uiButton", { buttonType: "action", label: `Go ${index}`, action: { ref: "a0" } }),
    ),
  );

const menu = (count: number) =>
  node(
    "uiMenu",
    { label: "More" },
    Array.makeBy(count, (index) =>
      node("uiMenuItem", { itemType: "action", label: `Item ${index}`, action: { ref: "a0" } }),
    ),
  );

const menuZone = (count: number) => node("uiActions", undefined, [menu(count)]);

const row = (buttons: number) =>
  node("uiRow", undefined, [
    line("Row"),
    ...Array.makeBy(buttons, (index) =>
      node("uiButton", { buttonType: "action", label: `Row ${index}`, action: { ref: "a0" } }),
    ),
  ]);

const metrics = (count: number) =>
  node(
    "uiMetrics",
    undefined,
    Array.makeBy(count, (index) => node("uiMetric", { label: `Metric ${index}`, value: index })),
  );

const metaList = (count: number) =>
  node(
    "uiMetaList",
    undefined,
    Array.makeBy(count, (index) => node("uiMetaItem", undefined, [text(`Meta ${index}`)])),
  );

const choices = (count: number) =>
  node(
    "uiChoiceGroup",
    { input: "i:vote", label: "Pick one", appearance: "list", scope: "viewer", results: "host" },
    Array.makeBy(count, (index) =>
      node("uiChoice", { value: `v${index}`, label: `Choice ${index}` }),
    ),
  );

const images = (count: number) =>
  Array.makeBy(count, (index) =>
    node("uiImage", {
      src: `https://example.com/${index}.png`,
      alt: `Graph ${index}`,
      aspect: "16:9",
      size: "md",
    }),
  );

const columns = (count: number) =>
  node(
    "uiColumns",
    undefined,
    Array.makeBy(count, (index) => node("uiColumn", undefined, [line(`Column ${index}`)])),
  );

const tab = (label: string, content: TreeNode) => node("uiTab", { label }, [content]);

const tabs = (label: string, content: ReadonlyArray<TreeNode>) =>
  node("uiTabs", { label }, content);

const tabCount = (count: number) =>
  tabs(
    "Views",
    Array.makeBy(count, (index) => tab(`Tab ${index}`, line(`${index}`))),
  );

const deepTree = (extraStack: boolean) =>
  tabs("Deep", [
    tab(
      "One",
      node("uiSection", { title: "Deep" }, [
        node("uiForm", { action: { ref: "a0" } }, [
          node("uiStack", undefined, [
            extraStack
              ? node("uiStack", undefined, [node("uiCallout", undefined, [deepProse()])])
              : node("uiCallout", undefined, [deepProse()]),
          ]),
          node("uiActions", undefined, [node("uiButton", { buttonType: "submit", label: "Send" })]),
        ]),
      ]),
    ),
    tab("Two", line("2")),
  ]);

const CASES: ReadonlyArray<LimitCase> = [
  { name: "nodes at the limit", tree: block(lines(TREE_LIMITS.nodes)), valid: true },
  { name: "nodes over the limit", tree: block(lines(TREE_LIMITS.nodes + 1)), valid: false },
  { name: "depth at the limit", tree: block([deepTree(false)]), valid: true },
  { name: "depth over the limit", tree: block([deepTree(true)]), valid: false },
  {
    name: "text at the per-node limit",
    tree: block([line("x".repeat(TREE_LIMITS.textPerNode))]),
    valid: true,
  },
  {
    name: "text over the per-node limit",
    tree: block([line("x".repeat(TREE_LIMITS.textPerNode + 1))]),
    valid: false,
  },
  { name: "prose at the limit", tree: block([prose(TREE_LIMITS.proseText)]), valid: true },
  { name: "prose over the limit", tree: block([prose(TREE_LIMITS.proseText + 1)]), valid: false },
  {
    name: "total text at the limit",
    tree: block(lines(TREE_LIMITS.totalText / TREE_LIMITS.textPerNode, "x".repeat(2000))),
    valid: true,
  },
  {
    name: "total text over the limit",
    tree: block(lines(TREE_LIMITS.totalText / TREE_LIMITS.textPerNode + 1, "x".repeat(2000))),
    valid: false,
  },
  { name: "empty actions", tree: block([node("uiActions", undefined, [])]), valid: false },
  {
    name: "buttons at the limit",
    tree: block([actions(TREE_LIMITS.buttonsPerActions)]),
    valid: true,
  },
  {
    name: "buttons over the limit",
    tree: block([actions(TREE_LIMITS.buttonsPerActions + 1)]),
    valid: false,
  },
  { name: "a menu-only action zone", tree: block([menuZone(2)]), valid: true },
  {
    name: "menu items at the limit",
    tree: block([menuZone(TREE_LIMITS.menuItems)]),
    valid: true,
  },
  {
    name: "menu items over the limit",
    tree: block([menuZone(TREE_LIMITS.menuItems + 1)]),
    valid: false,
  },
  { name: "row buttons at the limit", tree: block([row(TREE_LIMITS.buttonsPerRow)]), valid: true },
  {
    name: "row buttons over the limit",
    tree: block([row(TREE_LIMITS.buttonsPerRow + 1)]),
    valid: false,
  },
  {
    name: "metrics at the limit",
    tree: block([metrics(TREE_LIMITS.metricsPerGroup)]),
    valid: true,
  },
  {
    name: "metrics over the limit",
    tree: block([metrics(TREE_LIMITS.metricsPerGroup + 1)]),
    valid: false,
  },
  { name: "meta items at the limit", tree: block([metaList(TREE_LIMITS.metaItems)]), valid: true },
  {
    name: "meta items over the limit",
    tree: block([metaList(TREE_LIMITS.metaItems + 1)]),
    valid: false,
  },
  { name: "choices at the limit", tree: block([choices(TREE_LIMITS.choices)]), valid: true },
  { name: "choices over the limit", tree: block([choices(TREE_LIMITS.choices + 1)]), valid: false },
  { name: "images at the limit", tree: block(images(TREE_LIMITS.images)), valid: true },
  { name: "images over the limit", tree: block(images(TREE_LIMITS.images + 1)), valid: false },
  {
    name: "columns under the minimum",
    tree: block([columns(TREE_LIMITS.columnsMin - 1)]),
    valid: false,
  },
  { name: "columns at the minimum", tree: block([columns(TREE_LIMITS.columnsMin)]), valid: true },
  { name: "columns at the maximum", tree: block([columns(TREE_LIMITS.columnsMax)]), valid: true },
  {
    name: "columns over the maximum",
    tree: block([columns(TREE_LIMITS.columnsMax + 1)]),
    valid: false,
  },
  {
    name: "sibling tabs",
    tree: block([tabs("Views", [tab("One", line("1")), tab("Two", line("2"))])]),
    valid: true,
  },
  {
    name: "tabs under the minimum",
    tree: block([tabCount(TREE_LIMITS.tabsMin - 1)]),
    valid: false,
  },
  { name: "tabs at the maximum", tree: block([tabCount(TREE_LIMITS.tabsMax)]), valid: true },
  { name: "tabs over the maximum", tree: block([tabCount(TREE_LIMITS.tabsMax + 1)]), valid: false },
  {
    name: "nested tabs",
    tree: block([
      tabs("Outer", [
        tab("One", tabs("Inner", [tab("A", line("a")), tab("B", line("b"))])),
        tab("Two", line("2")),
      ]),
    ]),
    valid: false,
  },
  {
    name: "serialized bytes within the limit",
    tree: block(lines(240, "中".repeat(40))),
    valid: true,
  },
  {
    name: "serialized bytes over the limit",
    tree: block(lines(240, "中".repeat(83))),
    valid: false,
  },
  {
    name: "summary at the limit",
    tree: block(lines(1), "s".repeat(TREE_LIMITS.summary)),
    valid: true,
  },
  {
    name: "summary over the limit",
    tree: block(lines(1), "s".repeat(TREE_LIMITS.summary + 1)),
    valid: false,
  },
  { name: "blank summary", tree: block(lines(1), ""), valid: false },
];

describe("TREE_LIMITS", () => {
  it.effect("matches the canonical block catalog limits", () =>
    Effect.gen(function* () {
      const catalog = yield* Effect.promise(() => import(CATALOG_MODULE)).pipe(
        Effect.flatMap(Schema.decodeUnknown(CatalogLimitsSchema)),
        Effect.orDie,
      );

      expect(TREE_LIMITS).toEqual({
        ...catalog.BLOCK_UI_LIMITS,
        summary: catalog.BLOCK_UI_SUMMARY_MAX_LENGTH,
      });
    }),
  );

  it.effect.each(CASES)("agrees with the host validator: $name", ({ tree, valid }) =>
    Effect.gen(function* () {
      const hostIssues = yield* blockTreeIssues(tree);
      const localIssues = checkTree(tree, ACTIONS);

      expect({ host: hostIssues === "valid", local: localIssues.length === 0 }).toEqual({
        host: valid,
        local: valid,
      });
    }),
  );
});
