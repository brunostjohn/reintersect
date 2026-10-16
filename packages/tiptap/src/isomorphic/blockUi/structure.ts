import type { BlockUiContentType } from "./contentMatch.ts";
import type { BlockUiRule } from "./errors.ts";
import type { BlockUiDocument, BlockUiNode, BlockUiPath } from "./types.ts";
import { Array, HashMap, HashSet, Option, pipe } from "effect";
import { blockUiContentModel, canMatch, derive, nextTypes, nullable } from "./contentMatch.ts";
import { BLOCK_UI_EXCLUSIVE_MARKS } from "./contentModel.ts";
import { blockUiDisplayName, blockUiSentenceName } from "./displayNames.ts";
import { BLOCK_UI_ROOT } from "./names.ts";

interface ContentIssue {
  readonly reason: "invalidContent";
  readonly rule: BlockUiRule;
  readonly path: BlockUiPath;
  readonly message: string;
}

interface Visit {
  readonly node: BlockUiNode;
  readonly type: BlockUiContentType;
  readonly path: BlockUiPath;
}

const contentIssue = (path: BlockUiPath, message: string): ContentIssue => ({
  reason: "invalidContent",
  rule: "BlockUiContentModel",
  path,
  message,
});

const anatomyIssue = (path: BlockUiPath, message: string): ContentIssue => ({
  reason: "invalidContent",
  rule: "BlockUiAnatomy",
  path,
  message,
});

const MAX_LISTED_TYPES = 3;

const isRoot = (node: BlockUiNode) => node.type === BLOCK_UI_ROOT;

const missingContent = (node: BlockUiNode, next: ReadonlyArray<string>) =>
  next.length > MAX_LISTED_TYPES
    ? `${blockUiSentenceName(node.type)} is missing required content`
    : `${blockUiSentenceName(node.type)} needs ${Array.join(Array.map(next, blockUiDisplayName), " or ")}`;

const misplacedChild = (node: BlockUiNode, path: BlockUiPath, child: string) =>
  isRoot(node)
    ? anatomyIssue(
        path,
        `Blocks go header, body, actions, footer: ${blockUiDisplayName(BLOCK_UI_ROOT)} can't hold ${blockUiDisplayName(child)} here`,
      )
    : contentIssue(
        path,
        `${blockUiSentenceName(node.type)} can't hold ${blockUiDisplayName(child)} here`,
      );

const childPath = ({ type, path }: Visit, index: number) =>
  type.textblock ? path : [...path, "content", index];

const sequenceIssues = (visit: Visit) => {
  const { node, type, path } = visit;
  const children = node.content ?? [];
  const states = Array.scan(children, Option.some(type.expr), (state, child) =>
    Option.flatMap(state, (expr) => Option.liftPredicate(derive(expr, child.type), canMatch)),
  );
  const incomplete = isRoot(node) ? anatomyIssue : contentIssue;

  return pipe(
    Array.findFirstIndex(states, Option.isNone),
    Option.match({
      onSome: (index) => [
        misplacedChild(node, childPath(visit, index - 1), children[index - 1].type),
      ],
      onNone: () =>
        pipe(
          Array.lastNonEmpty(states),
          Option.filter((expr) => !nullable(expr)),
          Option.match({
            onNone: () => [],
            onSome: (expr) => [incomplete(path, missingContent(node, nextTypes(expr)))],
          }),
        ),
    }),
  );
};

const hasDistinctMarks = (marks: ReadonlyArray<string>) =>
  Array.dedupe(marks).length === marks.length &&
  (marks.length === 1 || !Array.some(marks, (mark) => HashSet.has(BLOCK_UI_EXCLUSIVE_MARKS, mark)));

const marksFit = (type: BlockUiContentType, child: BlockUiNode) => {
  const marks = Array.map(child.marks ?? [], (mark) => mark.type);

  return Array.isEmptyReadonlyArray(marks) || (type.marks && hasDistinctMarks(marks));
};

const markIssues = (visit: Visit) =>
  Array.filterMap(visit.node.content ?? [], (child, index) =>
    marksFit(visit.type, child)
      ? Option.none()
      : Option.some(
          contentIssue(
            childPath(visit, index),
            `${blockUiSentenceName(child.type)} has formatting that's repeated or not allowed inside ${blockUiDisplayName(visit.node.type)}`,
          ),
        ),
  );

const nodeIssues = (node: BlockUiNode, path: BlockUiPath): ReadonlyArray<ContentIssue> =>
  Option.match(HashMap.get(blockUiContentModel(), node.type), {
    onNone: () => [],
    onSome: (type) => {
      const visit = { node, type, path };

      return [
        ...sequenceIssues(visit),
        ...markIssues(visit),
        ...Array.flatMap(node.content ?? [], (child, index) =>
          child.type === "text" ? [] : nodeIssues(child, childPath(visit, index)),
        ),
      ];
    },
  });

export const blockUiStructureIssues = (document: BlockUiDocument) => nodeIssues(document, []);
