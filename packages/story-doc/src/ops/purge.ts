import type { StoryAgentOp } from "./schema.ts";
import type { OpContext, OpOutcome, PurgeOwnership, PurgeScope } from "./types.ts";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Node, Slice } from "@tiptap/pm/model";
import { ReplaceStep } from "@tiptap/pm/transform";
import { Array, Either, HashSet, Match, Option } from "effect";
import { childPositions } from "#anchors";
import { blockIdOf, blockIdsIn } from "./locate.ts";
import { applyStep } from "./primitives.ts";
import { purgeTextblock } from "./purgeInline.ts";
import {
  keptRunMessages,
  purgedRefsOf,
  purgeSources,
  quotePurged,
  referencePurged,
} from "./purgeRefs.ts";

type PurgeEvidenceOp = Extract<StoryAgentOp, { _tag: "purgeEvidence" }>;

interface PurgeNodeOptions {
  readonly node: Node;
  readonly owner: PurgeOwnership;
}

interface PurgedBlock {
  readonly node: Node;
  readonly pos: number;
  readonly next: Option.Option<Node>;
}

const PERSON_OWNED: PurgeOwnership = { machine: false, deletable: false };

const UNTOUCHED_TYPES: ReadonlySet<string> = new Set([
  STORY_NODE.title,
  STORY_NODE.region,
  STORY_NODE.live,
]);

const purgeRun = (scope: PurgeScope, run: Node) =>
  Option.match(keptRunMessages(scope.purged, run), {
    onNone: () => Option.some(run),
    onSome: (kept) =>
      Option.map(Option.liftPredicate(kept, Array.isNonEmptyReadonlyArray), (messageIds) =>
        run.type.create({ ...run.attrs, messageIds }, run.content, run.marks),
      ),
  });

const purgeChart = (scope: PurgeScope, { node: chart, owner }: PurgeNodeOptions) =>
  Option.match(purgeSources(scope.purged, chart.attrs.sources), {
    onNone: () => Option.some(chart),
    onSome: (sources) =>
      owner.machine
        ? Option.none<Node>()
        : Option.some(chart.type.create({ ...chart.attrs, sources }, chart.content, chart.marks)),
  });

const purgeNode = (scope: PurgeScope, { node, owner }: PurgeNodeOptions): Option.Option<Node> => {
  const owned = Option.match(blockIdOf(node), {
    onNone: () => owner,
    onSome: scope.ownershipOf,
  });

  return Match.value(node).pipe(
    Match.when(
      (each: Node) => UNTOUCHED_TYPES.has(each.type.name),
      (each) => Option.some(each),
    ),
    Match.when(
      (each: Node) => quotePurged(scope.purged, each) || referencePurged(scope.purged, each),
      () => Option.none<Node>(),
    ),
    Match.when(
      (each: Node) => each.type.name === STORY_NODE.messageRun,
      (run) => purgeRun(scope, run),
    ),
    Match.when(
      (each: Node) => each.type.name === STORY_NODE.chart,
      (chart) => purgeChart(scope, { node: chart, owner: owned }),
    ),
    Match.when(
      (each: Node) => each.isTextblock,
      (textblock) => purgeTextblock(scope, { node: textblock, owner: owned }),
    ),
    Match.when(
      (each: Node) => each.isLeaf,
      (leaf) => Option.some(leaf),
    ),
    Match.orElse((container) => purgeContainer(scope, { node: container, owner: owned })),
  );
};

const purgeContainer = (scope: PurgeScope, { node, owner }: PurgeNodeOptions) => {
  const children = Array.map(node.children, (child) => purgeNode(scope, { node: child, owner }));

  if (Array.every(children, (next, index) => Option.contains(next, node.child(index)))) {
    return Option.some(node);
  }

  const content = Fragment.fromArray(Array.getSomes(children));

  return content.childCount === 0 && !node.type.validContent(Fragment.empty)
    ? Option.none<Node>()
    : Option.fromNullable(node.type.createAndFill(node.attrs, content, node.marks));
};

const replacementOf = (next: Option.Option<Node>) =>
  Option.match(next, {
    onNone: () => Slice.empty,
    onSome: (node) => new Slice(Fragment.from(node), 0, 0),
  });

export const purgeEvidence = (context: OpContext, op: PurgeEvidenceOp): OpOutcome => {
  const machineBlockIds = HashSet.fromIterable(op.machineBlockIds);
  const deletableBlockIds = HashSet.fromIterable(op.deletableBlockIds);
  const machineOwned = (blockId: string) =>
    HashSet.has(machineBlockIds, blockId) && !context.options.isProtected(blockId);
  const scope: PurgeScope = {
    purged: purgedRefsOf(op.refs),
    ownershipOf: (blockId) => ({
      machine: machineOwned(blockId),
      deletable: machineOwned(blockId) && HashSet.has(deletableBlockIds, blockId),
    }),
  };
  const within = Option.map(Option.fromNullable(op.withinBlockIds), HashSet.fromIterable);
  const inScope = (node: Node) =>
    Option.match(within, {
      onNone: () => true,
      onSome: (blockIds) =>
        Array.some(blockIdsIn(node), (blockId) => HashSet.has(blockIds, blockId)),
    });
  const purged = Array.filterMap(
    Array.filter(childPositions(context.scratch.doc, 0), ({ node }) => inScope(node)),
    ({ node, pos }): Option.Option<PurgedBlock> => {
      const next = purgeNode(scope, { node, owner: PERSON_OWNED });

      return Option.contains(next, node) ? Option.none() : Option.some({ node, pos, next });
    },
  );
  const applied = Array.every(Array.reverse(purged), ({ node, pos, next }) =>
    applyStep(context.scratch, new ReplaceStep(pos, pos + node.nodeSize, replacementOf(next))),
  );

  return applied
    ? Either.right({
        before: Array.map(purged, ({ node }) => node),
        after: Array.getSomes(Array.map(purged, ({ next }) => next)),
        inverse: [],
      })
    : Either.left("invalidContent");
};
