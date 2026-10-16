import { Array, HashSet, Match, Number, Option, Predicate, Record, Schema } from "effect";

interface TreeNode {
  readonly type: string;
  readonly attrs?: { readonly [key: string]: unknown } | undefined;
  readonly content?: ReadonlyArray<TreeNode> | undefined;
  readonly text?: string | undefined;
}

interface SlotSource {
  readonly slot: string;
  readonly tree: unknown;
}

const TreeNodeSchema: Schema.Schema<TreeNode> = Schema.Struct({
  type: Schema.String,
  attrs: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
  content: Schema.optional(Schema.Array(Schema.suspend(() => TreeNodeSchema))),
  text: Schema.optional(Schema.String),
});

const decodeTree = Schema.decodeUnknownOption(TreeNodeSchema);

const decodeRows = Schema.decodeUnknownOption(Schema.Array(Schema.Unknown));

const decodeSize = Schema.decodeUnknownOption(Schema.Literal("thumb", "sm", "md", "full"));

const decodeAspect = Schema.decodeUnknownOption(Schema.Literal("1:1", "4:3", "16:9"));

const decodeNatural = Schema.decodeUnknownOption(
  Schema.Struct({ width: Schema.Positive, height: Schema.Positive }),
);

export const BLOCK_PX = {
  frame: 71,
  margin: 24,
  footerLine: 26,
  flowGap: 12,
  groupGap: 24,
  tightGap: 8,
  bodyLine: 21,
  titleLine: 22,
  headingLine: 24,
  codeLine: 20,
  codeInset: 24,
  header: 24,
  control: 32,
  item: 36,
  itemDescription: 18,
  step: 32,
  choice: 36,
  results: 34,
  tableRow: 37,
  tablePager: 44,
  chart: 224,
  donut: 268,
  tabs: 48,
  callout: 24,
  imageMin: 48,
  imageMax: 448,
} as const;

const FIXED_PX: { readonly [type: string]: number } = {
  uiFooter: 0,
  uiDivider: 1,
  uiMetaList: 18,
  uiToggle: 24,
  uiProgress: 26,
  uiButton: 32,
  uiMenu: 32,
  uiAvatarStack: 32,
  uiFact: 39,
  uiMetrics: 52,
  uiFile: 52,
  uiReference: 52,
  uiSelect: 60,
  uiTextInput: 60,
  uiDateTimePicker: 60,
};

const BODY_CHARS_PER_LINE = 70;
const TITLE_CHARS_PER_LINE = 56;
const TABLE_PAGE_SIZE = 10;
const LIST_PREVIEW_LIMIT = 30;
const LIST_PREVIEW_SIZE = 25;
const ACTIONS_PER_LINE = 4;

const IMAGE_WIDTH_PX = { thumb: 64, sm: 192, md: 384, full: 520 } as const;
const IMAGE_RATIOS = { "1:1": 1, "4:3": 3 / 4, "16:9": 9 / 16 } as const;

const GROUP_TYPES = HashSet.make(
  "uiSection",
  "uiColumns",
  "uiTabs",
  "uiForm",
  "uiStack",
  "uiCallout",
);

const TIGHT_FLOW_TYPES = HashSet.make("uiStack", "uiProse", "uiFacts", "bulletList", "orderedList");

const FLOW_TYPES = HashSet.make(
  "uiSection",
  "uiColumn",
  "uiTab",
  "uiForm",
  "uiQuote",
  "blockquote",
  "listItem",
);

type SlotTrees = ReadonlyMap<string, TreeNode>;

const childrenOf = (node: TreeNode) => node.content ?? [];

const textOf = (node: TreeNode): string =>
  node.text ?? Array.join(Array.map(childrenOf(node), textOf), "");

const linesOf = (text: string, perLine: number) =>
  Math.max(1, Math.ceil(text.trim().length / perLine));

const previewOf = (nodes: ReadonlyArray<TreeNode>) =>
  nodes.length > LIST_PREVIEW_LIMIT ? nodes.slice(0, LIST_PREVIEW_SIZE) : nodes;

const tableHeight = (node: TreeNode) => {
  const rows = Option.match(decodeRows(node.attrs?.rows), {
    onNone: () => 0,
    onSome: Array.length,
  });

  return (
    BLOCK_PX.tableRow * (1 + Math.min(rows, TABLE_PAGE_SIZE)) +
    (rows > TABLE_PAGE_SIZE ? BLOCK_PX.tablePager : 0)
  );
};

const imageRatio = (node: TreeNode) =>
  Option.match(decodeAspect(node.attrs?.aspect), {
    onSome: (aspect) => IMAGE_RATIOS[aspect],
    onNone: () =>
      Option.match(decodeNatural(node.attrs), {
        onSome: ({ width, height }) => height / width,
        onNone: () => IMAGE_RATIOS["16:9"],
      }),
  });

const imageHeight = (node: TreeNode) => {
  const size = Option.getOrElse(decodeSize(node.attrs?.size), () => "full" as const);
  if (size === "thumb") return IMAGE_WIDTH_PX.thumb;

  return Number.clamp(Math.round(IMAGE_WIDTH_PX[size] * imageRatio(node)), {
    minimum: BLOCK_PX.imageMin,
    maximum: BLOCK_PX.imageMax,
  });
};

const actionsHeight = (node: TreeNode) => {
  const lines = Math.max(1, Math.ceil(childrenOf(node).length / ACTIONS_PER_LINE));

  return lines * BLOCK_PX.control + (lines - 1) * BLOCK_PX.tightGap;
};

const gapBetween = (previous: TreeNode, next: TreeNode, root: boolean) =>
  HashSet.has(GROUP_TYPES, previous.type) ||
  HashSet.has(GROUP_TYPES, next.type) ||
  (root && next.type === "uiActions")
    ? BLOCK_PX.groupGap
    : BLOCK_PX.flowGap;

interface FlowOptions {
  readonly nodes: ReadonlyArray<TreeNode>;
  readonly slots: SlotTrees;
  readonly root?: boolean;
  readonly gap?: number | undefined;
}

const flowHeight = ({ nodes, slots, root = false, gap }: FlowOptions): number => {
  const placed = Array.filter(
    Array.map(nodes, (node) => ({ node, height: nodeHeight(node, slots) })),
    ({ height }) => height > 0,
  );

  return Array.reduce(placed, 0, (total, { node, height }, index) =>
    Option.match(Array.get(placed, index - 1), {
      onNone: () => total + height,
      onSome: (previous) => total + height + (gap ?? gapBetween(previous.node, node, root)),
    }),
  );
};

const largestOf = (nodes: ReadonlyArray<TreeNode>, slots: SlotTrees) =>
  Array.reduce(nodes, 0, (max, node) => Math.max(max, nodeHeight(node, slots)));

const slotHeight = (node: TreeNode, slots: SlotTrees) =>
  Option.match(Option.fromNullable(slots.get(String(node.attrs?.slot))), {
    onNone: () => 0,
    onSome: (tree) => flowHeight({ nodes: childrenOf(tree), slots: new Map() }),
  });

const containerHeight = (node: TreeNode, slots: SlotTrees) => {
  const nodes = childrenOf(node);

  if (HashSet.has(TIGHT_FLOW_TYPES, node.type)) {
    return flowHeight({ nodes: previewOf(nodes), slots, gap: BLOCK_PX.tightGap });
  }
  if (HashSet.has(FLOW_TYPES, node.type)) return flowHeight({ nodes, slots });

  return linesOf(textOf(node), BODY_CHARS_PER_LINE) * BLOCK_PX.bodyLine;
};

const nodeHeight = (node: TreeNode, slots: SlotTrees): number =>
  Option.getOrElse(Record.get(FIXED_PX, node.type), () =>
    Match.value(node.type).pipe(
      Match.when("uiAudienceSlot", () => slotHeight(node, slots)),
      Match.when("uiHeader", () =>
        Math.max(BLOCK_PX.header, linesOf(textOf(node), TITLE_CHARS_PER_LINE) * BLOCK_PX.titleLine),
      ),
      Match.when(
        "heading",
        () => linesOf(textOf(node), TITLE_CHARS_PER_LINE) * BLOCK_PX.headingLine,
      ),
      Match.when(
        "codeBlock",
        () => textOf(node).split("\n").length * BLOCK_PX.codeLine + BLOCK_PX.codeInset,
      ),
      Match.when("uiItemList", () =>
        Array.reduce(
          previewOf(childrenOf(node)),
          0,
          (total, item) => total + nodeHeight(item, slots),
        ),
      ),
      Match.when(
        "uiItem",
        () =>
          BLOCK_PX.item +
          (Array.some(childrenOf(node), ({ type }) => type === "uiItemDescription")
            ? BLOCK_PX.itemDescription
            : 0),
      ),
      Match.when("uiSteps", () => childrenOf(node).length * BLOCK_PX.step),
      Match.when(
        "uiChoiceGroup",
        () => childrenOf(node).length * BLOCK_PX.choice + BLOCK_PX.results,
      ),
      Match.when("uiTable", () => tableHeight(node)),
      Match.when("uiChart", () => (node.attrs?.kind === "donut" ? BLOCK_PX.donut : BLOCK_PX.chart)),
      Match.when("uiImage", () => imageHeight(node)),
      Match.when("uiActions", () => actionsHeight(node)),
      Match.when("uiColumns", () => largestOf(childrenOf(node), slots)),
      Match.when("uiRow", () => largestOf(childrenOf(node), slots)),
      Match.when("uiTabs", () => BLOCK_PX.tabs + largestOf(childrenOf(node).slice(0, 1), slots)),
      Match.when(
        "uiCallout",
        () => BLOCK_PX.callout + flowHeight({ nodes: childrenOf(node), slots }),
      ),
      Match.orElse(() => containerHeight(node, slots)),
    ),
  );

const footerHeight = (nodes: ReadonlyArray<TreeNode>) =>
  Array.some(nodes, ({ type }) => type === "uiFooter") ? BLOCK_PX.footerLine : 0;

const slotTreesOf = (slots: ReadonlyArray<SlotSource>): SlotTrees =>
  new Map(
    Array.filterMap(slots, ({ slot, tree }) =>
      Option.map(decodeTree(tree), (decoded) => [slot, decoded] as const),
    ),
  );

const rootHeight = (root: TreeNode, slots: ReadonlyArray<SlotSource>) =>
  BLOCK_PX.margin +
  BLOCK_PX.frame +
  flowHeight({ nodes: childrenOf(root), slots: slotTreesOf(slots), root: true }) +
  footerHeight(childrenOf(root));

const treeHeights = new WeakMap<object, number>();

const measureTree = (tree: unknown, slots: ReadonlyArray<SlotSource>) =>
  Option.map(decodeTree(tree), (root) => rootHeight(root, slots));

export const estimateBlockTree = (tree: unknown, slots: ReadonlyArray<SlotSource> = []) => {
  if (!Predicate.isObject(tree) || slots.length > 0) return measureTree(tree, slots);

  const cached = treeHeights.get(tree);
  if (cached !== undefined) return Option.some(cached);

  const measured = measureTree(tree, slots);
  if (Option.isSome(measured)) treeHeights.set(tree, measured.value);

  return measured;
};

export const estimateBlockFallback = (title: string, summary: string) => {
  const body = summary.trim() === title.trim() ? "" : summary.trim();

  return (
    BLOCK_PX.margin +
    BLOCK_PX.frame +
    linesOf(title, TITLE_CHARS_PER_LINE) * BLOCK_PX.titleLine +
    (body === "" ? 0 : BLOCK_PX.flowGap + linesOf(body, BODY_CHARS_PER_LINE) * BLOCK_PX.bodyLine)
  );
};
