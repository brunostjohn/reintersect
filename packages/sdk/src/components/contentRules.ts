import type { CompiledNode } from "@reintersect/jsx/internal";
import {
  ReintersectDocumentInvalidAttributesError,
  ReintersectDocumentInvalidStructureError,
} from "@reintersect/jsx";
import { errorFields } from "@reintersect/jsx/internal";
import { Array, Effect, HashSet, Match } from "effect";
import { blockUiDisplayName, blockUiSentenceName } from "#blockDisplayNames";
import {
  BLOCK_UI_AUDIENCE_NODES,
  BLOCK_UI_FLOW_PARENTS,
  BLOCK_UI_INLINE_NODES,
  BLOCK_UI_LEAF_NODES,
  BLOCK_UI_ROOT,
  BLOCK_UI_TEXT_WRAPPING_PARENTS,
  BLOCK_UI_TEXTBLOCK_NODES,
} from "./blockNames.generated";

type ContentRule = "children" | "flow" | "inline" | "leaf" | "paragraphs" | "prose";

type Path = ReadonlyArray<string | number>;

const AUDIENCE_PARENTS = HashSet.make<ReadonlyArray<string>>(...BLOCK_UI_FLOW_PARENTS);
const TEXT_WRAPPING = HashSet.make<ReadonlyArray<string>>(...BLOCK_UI_TEXT_WRAPPING_PARENTS);
const AUDIENCE = HashSet.make<ReadonlyArray<string>>(...BLOCK_UI_AUDIENCE_NODES);
const TEXTBLOCKS = HashSet.make<ReadonlyArray<string>>(...BLOCK_UI_TEXTBLOCK_NODES);
const LEAVES = HashSet.make<ReadonlyArray<string>>(
  ...BLOCK_UI_LEAF_NODES,
  ...BLOCK_UI_INLINE_NODES,
);
const INLINE = HashSet.make<ReadonlyArray<string>>(...BLOCK_UI_INLINE_NODES);
const PROSE = HashSet.make<ReadonlyArray<string>>(
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "blockquote",
  "codeBlock",
);

export const isInlineNode = (name: string) => HashSet.has(INLINE, name);

const ruleOf = (name: string): ContentRule =>
  Match.value(name).pipe(
    Match.when("uiProse", () => "prose" as const),
    Match.when("uiQuote", () => "paragraphs" as const),
    Match.when(
      (type) => HashSet.has(TEXT_WRAPPING, type),
      () => "flow" as const,
    ),
    Match.when(
      (type) => HashSet.has(TEXTBLOCKS, type),
      () => "inline" as const,
    ),
    Match.when(
      (type) => HashSet.has(LEAVES, type),
      () => "leaf" as const,
    ),
    Match.orElse(() => "children" as const),
  );

const structureError = (
  parent: string,
  path: Path,
  constraint: "inline-only" | "no-children" | "excluded-child",
  message: string,
) =>
  new ReintersectDocumentInvalidStructureError({
    ...errorFields(message, path),
    constraint,
    parent,
  });

type RunKind = "inline" | "node" | "prose";

const runKind = (child: CompiledNode): RunKind => {
  if (child.category === "inline") return "inline";
  if (HashSet.has(PROSE, child.node.type)) return "prose";
  return "node";
};

const runs = (children: ReadonlyArray<CompiledNode>) =>
  Array.match(children, {
    onEmpty: () => [],
    onNonEmpty: Array.groupWith(
      (left, right) => runKind(left) === runKind(right) && runKind(left) !== "node",
    ),
  });

const wrap = (type: string, run: ReadonlyArray<CompiledNode>) => ({
  type,
  content: Array.map(run, ({ node }) => node),
});

const flowContent = (parent: string, children: ReadonlyArray<CompiledNode>) =>
  Effect.forEach(runs(children), (run) => {
    const [first] = run;

    if (runKind(first) === "inline") return Effect.succeed([wrap("uiText", run)]);
    if (runKind(first) === "prose") return Effect.succeed([wrap("uiProse", run)]);
    if (first.node.type === BLOCK_UI_ROOT) {
      return Effect.fail(
        structureError(
          parent,
          first.path,
          "excluded-child",
          "A <Block> can't hold another <Block>.",
        ),
      );
    }
    return Effect.succeed([first.node]);
  }).pipe(Effect.map(Array.flatten));

const paragraphContent = (children: ReadonlyArray<CompiledNode>) =>
  Array.flatMap(runs(children), (run) => {
    const [first] = run;

    if (runKind(first) === "inline") return [wrap("paragraph", run)];
    return Array.flatMap(run, ({ node }) =>
      node.type === "uiProse" ? (node.content ?? []) : [node],
    );
  });

export const normalizeContent = (
  parent: string,
  children: ReadonlyArray<CompiledNode>,
  path: Path,
) =>
  Match.value(ruleOf(parent)).pipe(
    Match.when("flow", () => flowContent(parent, children)),
    Match.whenOr("prose", "paragraphs", () => Effect.succeed(paragraphContent(children))),
    Match.when("inline", () =>
      Array.every(children, ({ category }) => category === "inline")
        ? Effect.succeed(Array.map(children, ({ node }) => node))
        : Effect.fail(
            structureError(
              parent,
              path,
              "inline-only",
              `${blockUiSentenceName(parent)} holds only text and inline elements.`,
            ),
          ),
    ),
    Match.when("leaf", () =>
      Array.isEmptyReadonlyArray(children)
        ? Effect.succeed([])
        : Effect.fail(
            structureError(
              parent,
              path,
              "no-children",
              `${blockUiSentenceName(parent)} doesn't take children.`,
            ),
          ),
    ),
    Match.when("children", () => Effect.succeed(Array.map(children, ({ node }) => node))),
    Match.exhaustive,
  );

const misplacedAudience = (type: string, parent: string) =>
  HashSet.has(AUDIENCE, parent)
    ? `A ${blockUiDisplayName(type)} can't have its own audience here. Put the audience on the ${blockUiDisplayName(parent)} that holds it.`
    : `A ${blockUiDisplayName(type)} can't have an audience. Put the audience on a block-level element around it, such as a <Section> or <Stack>.`;

export const checkAudience = (
  parent: string,
  content: ReadonlyArray<{
    readonly type: string;
    readonly attrs?: Readonly<Record<string, unknown>>;
  }>,
  path: Path,
) =>
  Effect.forEach(content, (child, index) =>
    child.attrs?.audience === undefined ||
    (HashSet.has(AUDIENCE, child.type) && HashSet.has(AUDIENCE_PARENTS, parent))
      ? Effect.void
      : Effect.fail(
          new ReintersectDocumentInvalidAttributesError({
            ...errorFields(misplacedAudience(child.type, parent), [...path, "content", index]),
            attribute: "audience",
            element: child.type,
            reason: "conflicting",
            receivedType: "object",
          }),
        ),
  );
