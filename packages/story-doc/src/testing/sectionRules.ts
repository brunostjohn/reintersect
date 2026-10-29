import type { Node } from "@tiptap/pm/model";
import { STORY_BLOCK_ID_ATTR, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { ReplaceAroundStep, ReplaceStep, type Step, type Transform } from "@tiptap/pm/transform";
import { Array, Equivalence, Match, Option, Predicate, pipe } from "effect";
import { childPositions, type LocatedNode } from "#anchors";

interface SectionAncestor {
  readonly pos: number;
  readonly blockId: unknown;
}

const samePosition = Option.getEquivalence(Equivalence.number);

const sameSectionId = Option.getEquivalence(Equivalence.strict<unknown>());

const sectionAncestor = (doc: Node, pos: number) =>
  pipe(
    Option.liftPredicate(
      doc.resolve(pos),
      (resolved) => resolved.depth > 0 && resolved.node(1).type.name === STORY_NODE.privateSection,
    ),
    Option.map(
      (resolved): SectionAncestor => ({
        pos: resolved.before(1),
        blockId: resolved.node(1).attrs[STORY_BLOCK_ID_ATTR],
      }),
    ),
  );

const sectionPos = (doc: Node, pos: number) =>
  Option.map(sectionAncestor(doc, pos), (section) => section.pos);

const replacedBoundaries = (step: Step) =>
  Match.value(step).pipe(
    Match.when(Match.instanceOf(ReplaceStep), ({ from, to }) => [from, to]),
    Match.when(Match.instanceOf(ReplaceAroundStep), ({ from, gapFrom, gapTo, to }) => [
      from,
      gapFrom,
      gapTo,
      to,
    ]),
    Match.orElse(() => []),
  );

const staysInOneSection = (step: Step, doc: Node) =>
  Array.match(
    Array.map(replacedBoundaries(step), (pos) => sectionPos(doc, pos)),
    {
      onEmpty: () => true,
      onNonEmpty: ([first, ...rest]) => Array.every(rest, (each) => samePosition(first, each)),
    },
  );

const located = (parent: LocatedNode): ReadonlyArray<LocatedNode> =>
  Array.flatMap(childPositions(parent.node, parent.pos + 1), (child) => [
    child,
    ...(child.node.isTextblock || child.node.isLeaf ? [] : located(child)),
  ]);

const blockSections = (doc: Node) =>
  Array.filterMap(located({ node: doc, pos: -1 }), ({ node, pos }) =>
    Option.map(
      Option.liftPredicate(node.attrs[STORY_BLOCK_ID_ATTR], Predicate.isString),
      (blockId) =>
        [blockId, Option.map(sectionAncestor(doc, pos), (section) => section.blockId)] as const,
    ),
  );

export const keepsSectionMembership = (transform: Transform) => {
  const before = new Map(blockSections(transform.before));

  return (
    Array.every(transform.steps, (step, index) => staysInOneSection(step, transform.docs[index])) &&
    Array.every(blockSections(transform.doc), ([blockId, section]) =>
      Option.match(Option.fromNullable(before.get(blockId)), {
        onNone: () => true,
        onSome: (previous) => sameSectionId(previous, section),
      }),
    )
  );
};
