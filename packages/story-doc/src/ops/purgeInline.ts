import type { PurgedRefs, PurgeOwnership, PurgeScope } from "./types.ts";
import { Fragment, Mark, type Node } from "@tiptap/pm/model";
import { Array, Option } from "effect";
import { purgeSources, referencePurged } from "./purgeRefs.ts";

const CITATION_MARK = "provenance";

const WHITESPACE_START = /^\s/;

const WHITESPACE_END = /\s$/;

const WHITESPACE_ONLY = /^\s*$/;

interface PurgedInline {
  readonly node: Node;
  readonly citations: ReadonlyArray<Mark>;
  readonly dropped: boolean;
}

interface Segment {
  readonly nodes: ReadonlyArray<Node>;
  readonly cited: boolean;
  readonly dropped: boolean;
}

interface Trims {
  readonly start: boolean;
  readonly end: boolean;
}

interface Edge {
  readonly pick: (nodes: ReadonlyArray<Node>) => Option.Option<Node>;
  readonly pattern: RegExp;
}

interface TextblockPurgeOptions {
  readonly node: Node;
  readonly owner: PurgeOwnership;
}

interface DropSentencesOptions {
  readonly node: Node;
  readonly inline: Array.NonEmptyReadonlyArray<PurgedInline>;
  readonly deletable: boolean;
}

const START: Edge = { pick: Array.head, pattern: WHITESPACE_START };

const END: Edge = { pick: Array.last, pattern: WHITESPACE_END };

const isCitation = (mark: Mark) => mark.type.name === CITATION_MARK;

const purgeMark = (purged: PurgedRefs, mark: Mark) =>
  isCitation(mark)
    ? Option.match(purgeSources(purged, mark.attrs.sources), {
        onNone: () => Option.some(mark),
        onSome: (kept) =>
          Option.map(Option.liftPredicate(kept, Array.isNonEmptyReadonlyArray), (sources) =>
            mark.type.create({ ...mark.attrs, sources }),
          ),
      })
    : Option.some(mark);

const purgeInlineNode = (purged: PurgedRefs, node: Node): PurgedInline => {
  const citations = Array.filter(node.marks, isCitation);
  const marks = Array.filterMap(node.marks, (mark) => purgeMark(purged, mark));

  return {
    node: Mark.sameSet(marks, node.marks) ? node : node.mark(marks),
    citations,
    dropped: Array.isNonEmptyReadonlyArray(citations) && !Array.some(marks, isCitation),
  };
};

const segmentsOf = (inline: Array.NonEmptyReadonlyArray<PurgedInline>) =>
  Array.map(
    Array.groupWith(inline, (left, right) => Mark.sameSet(left.citations, right.citations)),
    (group): Segment => ({
      nodes: Array.map(group, ({ node }) => node),
      cited: Array.isNonEmptyReadonlyArray(Array.headNonEmpty(group).citations),
      dropped: Array.headNonEmpty(group).dropped,
    }),
  );

const spacedAt = (segment: Option.Option<Segment>, { pick, pattern }: Edge) =>
  Option.exists(
    segment,
    ({ nodes, cited }) =>
      !cited && Option.exists(pick(nodes), (node) => node.isText && pattern.test(node.textContent)),
  );

const isDropped = (segment: Option.Option<Segment>) =>
  Option.exists(segment, ({ dropped }) => dropped);

const trimsAt = (segments: ReadonlyArray<Segment>, index: number): Trims => {
  const at = (offset: number) => Array.get(segments, index + offset);

  return {
    start: isDropped(at(-1)) && spacedAt(at(0), START),
    end: isDropped(at(1)) && !spacedAt(at(2), START) && spacedAt(at(0), END),
  };
};

const trimText = (node: Node, { start, end }: Trims) => {
  const text = node.textContent;
  const kept = text.slice(start ? 1 : 0, end ? Math.max(text.length - 1, 0) : text.length);

  return Option.map(
    Option.liftPredicate(kept, (rest) => rest.length > 0),
    (rest) => (rest === text ? node : node.type.schema.text(rest, node.marks)),
  );
};

const trimSegment = (segment: Segment, trims: Trims) =>
  Array.filterMap(segment.nodes, (node, index) =>
    node.isText
      ? trimText(node, {
          start: trims.start && index === 0,
          end: trims.end && index === segment.nodes.length - 1,
        })
      : Option.some(node),
  );

const isBlank = (node: Node) => node.isText && WHITESPACE_ONLY.test(node.textContent);

const emptiedOfCitations = (
  segments: ReadonlyArray<Segment>,
  kept: ReadonlyArray<ReadonlyArray<Node>>,
) =>
  Option.match(
    Array.findFirstIndex(segments, ({ cited }) => cited),
    {
      onNone: () => false,
      onSome: (first) =>
        Array.every(segments, ({ cited, dropped }) => !cited || dropped) &&
        Array.every(Array.flatten(Array.drop(kept, first + 1)), isBlank),
    },
  );

const dropSentences = ({ node, inline, deletable }: DropSentencesOptions) => {
  const segments = segmentsOf(inline);
  const kept = Array.map(segments, (segment, index) =>
    segment.dropped ? Array.empty<Node>() : trimSegment(segment, trimsAt(segments, index)),
  );

  return deletable && emptiedOfCitations(segments, kept)
    ? Option.none<Node>()
    : Option.some(node.copy(Fragment.fromArray(Array.flatten(kept))));
};

export const purgeTextblock = (scope: PurgeScope, { node, owner }: TextblockPurgeOptions) => {
  const children = Array.filter(node.children, (child) => !referencePurged(scope.purged, child));
  const inline = Array.map(children, (child) => purgeInlineNode(scope.purged, child));
  const unchanged =
    children.length === node.childCount &&
    Array.every(inline, (each, index) => each.node === node.child(index));

  if (unchanged) return Option.some(node);

  const restyled = () =>
    Option.some(node.copy(Fragment.fromArray(Array.map(inline, ({ node: each }) => each))));

  return Array.match(inline, {
    onEmpty: restyled,
    onNonEmpty: (nonEmpty) =>
      owner.machine && Array.some(nonEmpty, ({ dropped }) => dropped)
        ? dropSentences({ node, inline: nonEmpty, deletable: owner.deletable })
        : restyled(),
  });
};
