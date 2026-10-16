import type { BlockUiDocument, BlockUiNode, BlockUiPath } from "./types.ts";
import { Array, HashSet, Number, Option, pipe, Record } from "effect";
import { graphemeLength } from "./attrs";
import { BLOCK_UI_REUSED_TEXTBLOCK_NODES, BLOCK_UI_TEXTBLOCK_NODES } from "./names.ts";

export const BLOCK_UI_LIMITS = {
  nodes: 250,
  depth: 14,
  serializedBytes: 64 * 1024,
  textPerNode: 2000,
  proseText: 10_000,
  totalText: 20_000,
  buttonsPerActions: 5,
  buttonsPerRow: 3,
  menuItems: 12,
  choices: 20,
  images: 10,
  columnsMin: 2,
  columnsMax: 3,
  tabsMin: 2,
  tabsMax: 6,
  metricsPerGroup: 6,
  metaItems: 6,
  proseListDepth: 2,
  actionArgsBytes: 2048,
} as const;

export const BLOCK_UI_TEXT_CAPS = {
  headerTitle: 80,
  headerTrailing: 24,
  itemTitle: 80,
  itemDescription: 280,
  itemTrailing: 24,
  metaItem: 60,
  fact: 120,
  footerText: 120,
} as const;

interface VisitedNode {
  readonly node: BlockUiNode;
  readonly path: BlockUiPath;
  readonly ancestors: ReadonlyArray<string>;
}

const TEXTBLOCKS = HashSet.make(...BLOCK_UI_TEXTBLOCK_NODES, ...BLOCK_UI_REUSED_TEXTBLOCK_NODES);

const TEXT_CAP_OF: { readonly [type: string]: number } = {
  uiHeaderTitle: BLOCK_UI_TEXT_CAPS.headerTitle,
  uiHeaderTrailing: BLOCK_UI_TEXT_CAPS.headerTrailing,
  uiItemTitle: BLOCK_UI_TEXT_CAPS.itemTitle,
  uiItemDescription: BLOCK_UI_TEXT_CAPS.itemDescription,
  uiItemTrailing: BLOCK_UI_TEXT_CAPS.itemTrailing,
  uiMetaItem: BLOCK_UI_TEXT_CAPS.metaItem,
  uiFact: BLOCK_UI_TEXT_CAPS.fact,
};

export const limitIssue = (path: BlockUiPath, message: string) => ({
  reason: "limitExceeded" as const,
  rule: "BlockUiLimit" as const,
  path,
  message,
});

const visit = (
  node: BlockUiNode,
  path: BlockUiPath,
  ancestors: ReadonlyArray<string>,
): ReadonlyArray<VisitedNode> =>
  node.type === "text"
    ? []
    : [
        { node, path, ancestors },
        ...Array.flatMap(node.content ?? [], (child, index) =>
          visit(child, [...path, "content", index], [...ancestors, node.type]),
        ),
      ];

const textOf = (node: BlockUiNode): string =>
  node.type === "text" ? (node.text ?? "") : Array.join(Array.map(node.content ?? [], textOf), "");

const textLength = (node: BlockUiNode) => textOf(node).length;

const childCount = (node: BlockUiNode, types: ReadonlyArray<string>) =>
  Array.length(Array.filter(node.content ?? [], (child) => Array.contains(types, child.type)));

interface LimitCheck {
  readonly message: string;
  readonly exceeded: (visited: VisitedNode) => boolean;
}

interface ChildLimit {
  readonly parent: string;
  readonly children: ReadonlyArray<string>;
  readonly min?: number;
  readonly max: number;
  readonly message: string;
}

const CHILD_LIMITS: ReadonlyArray<ChildLimit> = [
  {
    parent: "uiActions",
    children: ["uiButton"],
    max: BLOCK_UI_LIMITS.buttonsPerActions,
    message: `Actions hold at most ${BLOCK_UI_LIMITS.buttonsPerActions} buttons`,
  },
  {
    parent: "uiRow",
    children: ["uiButton", "uiMenu"],
    max: BLOCK_UI_LIMITS.buttonsPerRow,
    message: `Rows hold at most ${BLOCK_UI_LIMITS.buttonsPerRow} buttons`,
  },
  {
    parent: "uiMenu",
    children: ["uiMenuItem"],
    max: BLOCK_UI_LIMITS.menuItems,
    message: `Menus hold at most ${BLOCK_UI_LIMITS.menuItems} items`,
  },
  {
    parent: "uiChoiceGroup",
    children: ["uiChoice"],
    max: BLOCK_UI_LIMITS.choices,
    message: `Choice groups hold at most ${BLOCK_UI_LIMITS.choices} choices`,
  },
  {
    parent: "uiColumns",
    children: ["uiColumn"],
    min: BLOCK_UI_LIMITS.columnsMin,
    max: BLOCK_UI_LIMITS.columnsMax,
    message: `Columns hold ${BLOCK_UI_LIMITS.columnsMin} to ${BLOCK_UI_LIMITS.columnsMax} columns`,
  },
  {
    parent: "uiTabs",
    children: ["uiTab"],
    min: BLOCK_UI_LIMITS.tabsMin,
    max: BLOCK_UI_LIMITS.tabsMax,
    message: `Tabs hold ${BLOCK_UI_LIMITS.tabsMin} to ${BLOCK_UI_LIMITS.tabsMax} tabs`,
  },
  {
    parent: "uiMetrics",
    children: ["uiMetric"],
    max: BLOCK_UI_LIMITS.metricsPerGroup,
    message: `Metrics hold at most ${BLOCK_UI_LIMITS.metricsPerGroup} metrics`,
  },
  {
    parent: "uiMetaList",
    children: ["uiMetaItem"],
    max: BLOCK_UI_LIMITS.metaItems,
    message: `Meta lists hold at most ${BLOCK_UI_LIMITS.metaItems} items`,
  },
];

const childrenOutside =
  ({ parent, children, min = 0, max }: ChildLimit) =>
  ({ node }: VisitedNode) =>
    node.type === parent &&
    !Number.between(childCount(node, children), { minimum: min, maximum: max });

const NODE_LIMIT_CHECKS: ReadonlyArray<LimitCheck> = [
  {
    message: `Blocks can nest at most ${BLOCK_UI_LIMITS.depth} levels`,
    exceeded: ({ ancestors }) => ancestors.length >= BLOCK_UI_LIMITS.depth,
  },
  {
    message: `Text can be at most ${BLOCK_UI_LIMITS.textPerNode} characters`,
    exceeded: ({ node, ancestors }) =>
      HashSet.has(TEXTBLOCKS, node.type) &&
      !ancestors.includes("uiProse") &&
      textLength(node) > BLOCK_UI_LIMITS.textPerNode,
  },
  {
    message: `Prose can be at most ${BLOCK_UI_LIMITS.proseText} characters`,
    exceeded: ({ node }) => node.type === "uiProse" && textLength(node) > BLOCK_UI_LIMITS.proseText,
  },
  ...Array.map(CHILD_LIMITS, (limit) => ({
    message: limit.message,
    exceeded: childrenOutside(limit),
  })),
];

const textCapOf = ({ node, ancestors }: VisitedNode) =>
  node.type === "uiText" && ancestors.at(-1) === "uiFooter"
    ? Option.some(BLOCK_UI_TEXT_CAPS.footerText)
    : Record.get(TEXT_CAP_OF, node.type);

const textCapIssues = (visited: VisitedNode) =>
  pipe(
    textCapOf(visited),
    Option.filter((cap) => graphemeLength(textOf(visited.node)) > cap),
    Option.match({
      onNone: () => [],
      onSome: (cap) => [
        {
          reason: "limitExceeded" as const,
          rule: "BlockUiTextLength" as const,
          path: visited.path,
          message: `Keep this to ${cap} characters or fewer`,
        },
      ],
    }),
  );

const nodeLimitIssues = (visited: VisitedNode) => [
  ...Array.filterMap(NODE_LIMIT_CHECKS, ({ message, exceeded }) =>
    exceeded(visited) ? Option.some(limitIssue(visited.path, message)) : Option.none(),
  ),
  ...textCapIssues(visited),
];

interface CountIssueOptions {
  readonly visited: ReadonlyArray<VisitedNode>;
  readonly max: number;
  readonly message: string;
}

const countIssues = ({ visited, max, message }: CountIssueOptions) =>
  Option.match(Array.get(visited, max), {
    onNone: () => [],
    onSome: ({ path }) => [limitIssue(path, message)],
  });

export const blockUiLimitIssues = (document: BlockUiDocument) => {
  const visited = Array.flatMap(document.content, (child, index) =>
    visit(child, ["content", index], []),
  );
  const images = Array.filter(visited, ({ node }) => node.type === "uiImage");

  return [
    ...countIssues({
      visited,
      max: BLOCK_UI_LIMITS.nodes,
      message: `Blocks can have at most ${BLOCK_UI_LIMITS.nodes} nodes`,
    }),
    ...countIssues({
      visited: images,
      max: BLOCK_UI_LIMITS.images,
      message: `Blocks can show at most ${BLOCK_UI_LIMITS.images} images`,
    }),
    ...(textLength({ type: "uiBlock", content: document.content }) > BLOCK_UI_LIMITS.totalText
      ? [limitIssue([], `Blocks can hold at most ${BLOCK_UI_LIMITS.totalText} characters of text`)]
      : []),
    ...Array.flatMap(visited, nodeLimitIssues),
  ];
};
