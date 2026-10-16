import type { ActionTable, BlockTree, TreeIssues, TreeNode } from "./types";
import { ReintersectAppBlockTreeSchema } from "@reintersect/api/apps";
import { Array, Either, Option, ParseResult, Predicate, pipe, Record, Schema } from "effect";
import { blockUiIssueText, blockUiPathText, checkBlockUiDocument } from "#blockCatalog";
import { BLOCK_UI_LIMITS, BLOCK_UI_SUMMARY_MAX_LENGTH } from "./blockLimits.generated";

export const TREE_LIMITS = { ...BLOCK_UI_LIMITS, summary: BLOCK_UI_SUMMARY_MAX_LENGTH } as const;

type TreePath = ReadonlyArray<string | number>;

interface Visited {
  readonly node: TreeNode;
  readonly path: TreePath;
}

const RefSchema = Schema.Struct({ ref: Schema.String });

const decodeAppTree = Schema.decodeUnknownEither(ReintersectAppBlockTreeSchema);

const isPathPart = Predicate.or(Predicate.isString, Predicate.isNumber);

const malformedIssues = (error: ParseResult.ParseError) =>
  Array.map(ParseResult.ArrayFormatter.formatErrorSync(error), ({ message, path }) => {
    const parts = Array.filter(path, isPathPart);

    return Array.isEmptyReadonlyArray(parts)
      ? message
      : `${message} (at ${blockUiPathText(parts)})`;
  });

const catalogIssues = (tree: BlockTree) =>
  Either.match(decodeAppTree(tree), {
    onLeft: malformedIssues,
    onRight: (decoded) =>
      Either.match(checkBlockUiDocument(decoded), {
        onLeft: ({ issues }) => Array.map(issues, (issue) => blockUiIssueText(tree, issue)),
        onRight: () => [],
      }),
  });

const visit = (node: TreeNode, path: TreePath): ReadonlyArray<Visited> => [
  { node, path },
  ...Array.flatMap(node.content ?? [], (child, index) => visit(child, [...path, "content", index])),
];

const bytesOf = (value: unknown) =>
  Either.getOrElse(
    Either.try(() => new TextEncoder().encode(JSON.stringify(value)).length),
    () => Infinity,
  );

const refsIn = (value: unknown): ReadonlyArray<string> =>
  Option.match(Schema.decodeUnknownOption(RefSchema)(value), {
    onSome: ({ ref }) => [ref],
    onNone: () => {
      if (globalThis.Array.isArray(value)) return Array.flatMap(value, refsIn);
      return Predicate.isRecord(value) ? Array.flatMap(Record.values(value), refsIn) : [];
    },
  });

const unboundRefIssues = (tree: BlockTree, actions: ActionTable) =>
  pipe(
    Array.flatMap(tree.content, (node, index) => visit(node, ["content", index])),
    Array.flatMap(({ node, path }) =>
      Array.filterMap(refsIn(node.attrs ?? {}), (ref) =>
        Object.hasOwn(actions, ref)
          ? Option.none()
          : Option.some(
              blockUiIssueText(tree, {
                path,
                message: `The action ref "${ref}" isn't in the block's action table`,
              }),
            ),
      ),
    ),
  );

const argsIssues = (actions: ActionTable) =>
  Array.filterMap(Record.values(actions), (call) =>
    bytesOf(call.args ?? null) > TREE_LIMITS.actionArgsBytes
      ? Option.some(
          `Action args can be at most ${TREE_LIMITS.actionArgsBytes} bytes (action "${call.name}")`,
        )
      : Option.none(),
  );

export const structureIssues = (
  tree: BlockTree,
  actions: Option.Option<ActionTable>,
): TreeIssues => [
  ...catalogIssues(tree),
  ...Option.match(actions, {
    onNone: () => [],
    onSome: (table) => [...unboundRefIssues(tree, table), ...argsIssues(table)],
  }),
];
