import type { BlockUiRule } from "./errors.ts";
import type { BlockUiDocument, BlockUiNode, BlockUiPath } from "./types.ts";
import { Array, HashSet, Option, Schema } from "effect";
import { blockUiSentenceName } from "./displayNames.ts";
import { BLOCK_UI_LIMITS } from "./limits.ts";

export interface RuleVisit {
  readonly node: BlockUiNode;
  readonly path: BlockUiPath;
  readonly ancestors: ReadonlyArray<string>;
  readonly form: Option.Option<BlockUiPath>;
  readonly insideAudience: boolean;
}

interface RuleIssueOptions {
  readonly rule: BlockUiRule;
  readonly path: BlockUiPath;
  readonly message: string;
}

interface Keyed {
  readonly key: string;
  readonly label: string;
  readonly path: BlockUiPath;
}

interface DuplicateIssuesOptions {
  readonly keyed: ReadonlyArray<Keyed>;
  readonly rule: BlockUiRule;
  readonly message: (label: string) => string;
}

interface NestingRule {
  readonly rule: BlockUiRule;
  readonly breaks: (visit: RuleVisit) => boolean;
  readonly message: (visit: RuleVisit) => string;
}

const WIDE_NODES = HashSet.make("uiTable", "uiChart", "uiProse");
const LIST_NODES = HashSet.make("bulletList", "orderedList");
const QUOTED_OR_LISTED = HashSet.make("listItem", "blockquote");
const PROSE_BLOCKS = HashSet.make("heading", "codeBlock");

export const ruleIssue = ({ rule, path, message }: RuleIssueOptions) => ({
  reason: "invalidContent" as const,
  rule,
  path,
  message,
});

export const attrsWhen =
  <A, I>(matches: (type: string) => boolean, schema: Schema.Schema<A, I>) =>
  ({ node }: RuleVisit) =>
    matches(node.type) ? Schema.decodeUnknownOption(schema)(node.attrs ?? {}) : Option.none();

export const duplicateIssues = ({ keyed, rule, message }: DuplicateIssuesOptions) =>
  Array.filterMap(keyed, ({ key, label, path }, index) =>
    Array.some(keyed.slice(0, index), (earlier) => earlier.key === key)
      ? Option.some(ruleIssue({ rule, path, message: message(label) }))
      : Option.none(),
  );

export const carriesAudience = (node: BlockUiNode) => node.attrs?.audience !== undefined;

const visit = (entry: RuleVisit): ReadonlyArray<RuleVisit> => {
  const { node, path, ancestors, form, insideAudience } = entry;

  return [
    entry,
    ...Array.flatMap(node.content ?? [], (child, index) =>
      visit({
        node: child,
        path: [...path, "content", index],
        ancestors: [...ancestors, node.type],
        form: node.type === "uiForm" ? Option.orElse(form, () => Option.some(path)) : form,
        insideAudience: insideAudience || carriesAudience(node),
      }),
    ),
  ];
};

export const ruleVisits = (document: BlockUiDocument) =>
  Array.flatMap(document.content, (child, index) =>
    visit({
      node: child,
      path: ["content", index],
      ancestors: [],
      form: Option.none(),
      insideAudience: false,
    }),
  );

const within = ({ ancestors }: RuleVisit, types: HashSet.HashSet<string>) =>
  Array.some(ancestors, (type) => HashSet.has(types, type));

const isNested = (visited: RuleVisit, type: string) =>
  visited.node.type === type && Array.contains(visited.ancestors, type);

const hasMark = (node: BlockUiNode, type: string) =>
  Array.some(node.marks ?? [], (mark) => mark.type === type);

const listDepth = ({ ancestors }: RuleVisit) =>
  Array.length(Array.filter(ancestors, (type) => HashSet.has(LIST_NODES, type)));

const isLinkedInline = (node: BlockUiNode) =>
  hasMark(node, "link") ||
  node.type === "mention" ||
  (node.type === "uiPerson" && node.attrs?.href !== undefined);

const titleHoldsLink = (container: BlockUiNode, titleType: string) =>
  container.attrs?.href !== undefined &&
  Array.some(
    Array.filter(container.content ?? [], (child) => child.type === titleType),
    (title) => Array.some(title.content ?? [], isLinkedInline),
  );

const LinkedRowsSchema = Schema.Struct({
  columns: Schema.NonEmptyArray(Schema.Struct({ key: Schema.String })),
  rows: Schema.Array(
    Schema.Struct({
      cells: Schema.Record({ key: Schema.String, value: Schema.Unknown }),
      href: Schema.optional(Schema.String),
    }),
  ),
});

const isLinkedCell = Schema.is(Schema.Struct({ href: Schema.String }));

const rowTitleHoldsLink = (table: BlockUiNode) =>
  Option.exists(
    Schema.decodeUnknownOption(LinkedRowsSchema)(table.attrs ?? {}),
    ({ columns: [title], rows }) =>
      Array.some(rows, ({ cells, href }) => href !== undefined && isLinkedCell(cells[title.key])),
  );

const NESTING_RULES: ReadonlyArray<NestingRule> = [
  {
    rule: "BlockUiSectionDepth",
    breaks: (visited) => isNested(visited, "uiSection"),
    message: () => "Sections sit only at block, tab or form level, one deep",
  },
  {
    rule: "BlockUiTabsNesting",
    breaks: (visited) => isNested(visited, "uiTabs"),
    message: () => "Tabs cannot be nested",
  },
  {
    rule: "BlockUiStackNesting",
    breaks: (visited) => isNested(visited, "uiStack"),
    message: () => "Stacks cannot hold another stack",
  },
  {
    rule: "BlockUiWideInColumn",
    breaks: (visited) =>
      HashSet.has(WIDE_NODES, visited.node.type) && Array.contains(visited.ancestors, "uiColumn"),
    message: ({ node }) =>
      `${blockUiSentenceName(node.type)} needs the full width; move it out of the <Column>`,
  },
  {
    rule: "BlockUiProseDepth",
    breaks: (visited) =>
      HashSet.has(LIST_NODES, visited.node.type) &&
      listDepth(visited) >= BLOCK_UI_LIMITS.proseListDepth,
    message: () => `Lists nest at most ${BLOCK_UI_LIMITS.proseListDepth} levels`,
  },
  {
    rule: "BlockUiProseDepth",
    breaks: (visited) => isNested(visited, "blockquote"),
    message: () => "Quotes cannot hold quotes",
  },
  {
    rule: "BlockUiProseDepth",
    breaks: (visited) =>
      HashSet.has(PROSE_BLOCKS, visited.node.type) && within(visited, QUOTED_OR_LISTED),
    message: () => "Headings and code blocks can't sit in a list or quote",
  },
  {
    rule: "BlockUiMarkCombination",
    breaks: ({ node }) => hasMark(node, "strike") && hasMark(node, "link"),
    message: () => "Struck text can't be a link",
  },
  {
    rule: "BlockUiLinkedHeaderTitle",
    breaks: ({ node }) => node.type === "uiHeader" && titleHoldsLink(node, "uiHeaderTitle"),
    message: () => "A linked header's title can't hold links",
  },
  {
    rule: "BlockUiLinkedItemTitle",
    breaks: ({ node }) => node.type === "uiItem" && titleHoldsLink(node, "uiItemTitle"),
    message: () => "A linked item's title can't hold links",
  },
  {
    rule: "BlockUiLinkedRowTitle",
    breaks: ({ node }) => node.type === "uiTable" && rowTitleHoldsLink(node),
    message: () => "A linked row's first cell can't hold a link",
  },
];

export const nestingIssues = (visited: RuleVisit) =>
  Array.filterMap(NESTING_RULES, ({ rule, breaks, message }) =>
    breaks(visited)
      ? Option.some(ruleIssue({ rule, path: visited.path, message: message(visited) }))
      : Option.none(),
  );
