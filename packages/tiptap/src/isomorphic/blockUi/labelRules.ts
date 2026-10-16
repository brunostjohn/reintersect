import type { BlockUiNode } from "./types.ts";
import { Array, HashSet, Option, pipe, Record, Schema } from "effect";
import { hasVisibleText, normalizedLabel } from "./attrs";
import { blockUiDisplayName } from "./displayNames.ts";
import { BLOCK_UI_UNSUPPORTED_INLINE } from "./names.ts";
import { duplicateIssues, type RuleVisit, ruleIssue } from "./structureRules.ts";

const ZONE_CHILDREN = ["uiButton", "uiMenu"];

const LABEL_GROUPS: { readonly [parent: string]: ReadonlyArray<string> } = {
  uiChoiceGroup: ["uiChoice"],
  uiMenu: ["uiMenuItem"],
  uiTabs: ["uiTab"],
  uiActions: ZONE_CHILDREN,
  uiRow: ZONE_CHILDREN,
  uiFacts: ["uiFact"],
  uiMetrics: ["uiMetric"],
};

const VISIBLE_TEXT_MESSAGES: { readonly [type: string]: string } = {
  uiHeaderTitle: "Labels need visible text",
  uiItemTitle: "Labels need visible text",
  uiFact: "Labels need visible text",
  uiMetaItem: "Labels need visible text",
  codeBlock: "Code blocks need visible text",
};
const BLANK_INLINE_NODES = HashSet.make("hardBreak", BLOCK_UI_UNSUPPORTED_INLINE);

const LabelAttrsSchema = Schema.Struct({ label: Schema.String });

const uniqueLabelIssues = ({ node, path }: RuleVisit) =>
  Option.match(Record.get(LABEL_GROUPS, node.type), {
    onNone: () => [],
    onSome: (children) =>
      duplicateIssues({
        keyed: Array.filterMap(node.content ?? [], (child, index) =>
          Array.contains(children, child.type)
            ? Option.map(
                Schema.decodeUnknownOption(LabelAttrsSchema)(child.attrs ?? {}),
                ({ label }) => ({
                  key: normalizedLabel(label),
                  label,
                  path: [...path, "content", index],
                }),
              )
            : Option.none(),
        ),
        rule: "BlockUiUniqueLabel",
        message: (label) =>
          `"${label}" is used twice in this ${blockUiDisplayName(node.type)}; labels must be unique`,
      }),
  });

const textOf = (node: BlockUiNode) =>
  Array.join(
    Array.map(node.content ?? [], (child) => child.text ?? ""),
    "",
  );

const showsSomething = (node: BlockUiNode) =>
  hasVisibleText(textOf(node)) ||
  Array.some(
    node.content ?? [],
    (child) => child.type !== "text" && !HashSet.has(BLANK_INLINE_NODES, child.type),
  );

const visibleTextIssues = ({ node, path }: RuleVisit) =>
  pipe(
    Record.get(VISIBLE_TEXT_MESSAGES, node.type),
    Option.filter(() => !showsSomething(node)),
    Option.match({
      onNone: () => [],
      onSome: (message) => [ruleIssue({ rule: "BlockUiVisibleText", path, message })],
    }),
  );

export const labelIssues = (visited: RuleVisit) => [
  ...uniqueLabelIssues(visited),
  ...visibleTextIssues(visited),
];
