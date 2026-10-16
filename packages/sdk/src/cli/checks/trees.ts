import type { AppSpec } from "#app/specTypes";
import type { BlockTree, TreeNode } from "#testing/types";
import type { CheckFinding, RenderedBlock } from "./types";
import { Array, Effect, Either, HashSet, Option, pipe } from "effect";
import { docsPage } from "#cli/constants";
import { LUCIDE_ICON_NAMES } from "#components/lucideIcons.generated";
import { checkTree } from "#testing/check";
import { treeWarnings } from "#testing/warnings";
import { errorFinding, warningFinding } from "./findings";
import { formFindings } from "./forms";
import { HostCatalog } from "./hostCatalog";
import { nodesOf, sectionHandle, stringAttr } from "./treeWalk";

const APP_ICON = "app";

interface SectionUse {
  readonly name: string;
  readonly node: TreeNode;
}

export const KNOWN_ICONS = HashSet.make<ReadonlyArray<string>>(...LUCIDE_ICON_NAMES, APP_ICON);

const warningFindings = (rendered: RenderedBlock) =>
  Array.map(treeWarnings(rendered.tree), (warning) =>
    warningFinding({
      code: "block-tree-warning",
      message: `Block "${rendered.block.type}": ${warning}`,
    }),
  );

const issueFindings = (rendered: RenderedBlock, issues: ReadonlyArray<string>) =>
  Array.map(issues, (issue) =>
    errorFinding({
      code: "block-tree-invalid",
      message: `Block "${rendered.block.type}" renders a tree Reintersect rejects: ${issue}`,
      hint: `Read the nesting rules and limits at ${docsPage("blocks/limits")}`,
    }),
  );

const sectionUses = (tree: TreeNode) =>
  Array.filterMap(nodesOf(tree), (node) =>
    pipe(
      sectionHandle(node, node.type === "uiSection" ? "handle" : "section"),
      Option.map((name): SectionUse => ({ name, node })),
    ),
  );

const sectionFindings = (spec: AppSpec, rendered: RenderedBlock) =>
  pipe(
    sectionUses(rendered.tree),
    Array.filter(({ name }) => !rendered.block.sections.includes(name)),
    Array.dedupeWith((left, right) => left.name === right.name),
    Array.map(({ name }) => {
      const owner = Array.findFirst(
        spec.blocks,
        (other) => other.type !== rendered.block.type && other.sections.includes(name),
      );

      return errorFinding({
        code: "section-handle-foreign",
        message: Option.match(owner, {
          onNone: () =>
            `Block "${rendered.block.type}" uses the section handle "${name}", which it doesn't declare.`,
          onSome: (other) =>
            `Block "${rendered.block.type}" uses the section handle "${name}" from block "${other.type}".`,
        }),
        hint: `Declare it in sections on block "${rendered.block.type}" and use the handle from that block's render context.`,
      });
    }),
  );

const iconKey = (node: TreeNode) => (node.type === "uiIcon" ? "name" : "icon");

const unknownIcon = (node: TreeNode) =>
  Option.filter(stringAttr(node, iconKey(node)), (icon) => !HashSet.has(KNOWN_ICONS, icon));

const withKnownIcon = (node: TreeNode): TreeNode => ({
  ...node,
  ...(Option.isSome(unknownIcon(node)) && { attrs: { ...node.attrs, [iconKey(node)]: APP_ICON } }),
  ...(node.content !== undefined && { content: Array.map(node.content, withKnownIcon) }),
});

const withKnownIcons = (tree: BlockTree) => ({
  ...tree,
  content: Array.map(tree.content, withKnownIcon),
});

const iconFindings = (rendered: RenderedBlock) =>
  pipe(
    nodesOf(rendered.tree),
    Array.filterMap(unknownIcon),
    Array.dedupe,
    Array.map((icon) =>
      errorFinding({
        code: "icon-unknown",
        message: `Block "${rendered.block.type}" uses the icon "${icon}", which Reintersect doesn't render.`,
        hint: "Pick an icon from the IconName list in @reintersect/sdk/components.",
      }),
    ),
  );

const blockFindings = (spec: AppSpec, rendered: RenderedBlock, issues: ReadonlyArray<string>) => [
  ...issueFindings(rendered, issues),
  ...iconFindings(rendered),
  ...warningFindings(rendered),
  ...sectionFindings(spec, rendered),
  ...formFindings(rendered),
];

const sdkFindings = (spec: AppSpec, rendered: ReadonlyArray<RenderedBlock>) =>
  Array.flatMap(rendered, (block) =>
    blockFindings(spec, block, checkTree(withKnownIcons(block.tree), block.actions)),
  );

export const treeFindings = Effect.fn("cli.check.trees")(function* (
  spec: AppSpec,
  rendered: ReadonlyArray<RenderedBlock>,
) {
  const catalog = yield* HostCatalog;

  if (Array.isEmptyReadonlyArray(rendered)) return [];

  const hosted = yield* Effect.either(
    catalog.validator(Array.map(rendered, ({ tree }) => withKnownIcons(tree))),
  );

  return Either.match(hosted, {
    onLeft: (): ReadonlyArray<CheckFinding> => sdkFindings(spec, rendered),
    onRight: (issues) =>
      Array.flatten(
        Array.zipWith(rendered, issues, (block, blockIssues) =>
          blockFindings(spec, block, blockIssues),
        ),
      ),
  });
});
