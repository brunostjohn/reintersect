import type { PurgeEvidenceRef } from "@reintersect/story-doc";
import type { Mark, Node } from "@tiptap/pm/model";
import type { StoryCitationRef } from "#collab/types";
import {
  quoteEvidenceRef,
  referenceEvidenceRef,
  runEvidenceRefs,
  StoryBlockIdSchema,
  sourcesEvidenceRefs,
} from "@reintersect/story-doc";
import { QUOTE_NODE_TYPE } from "@reintersect/tiptap/isomorphic/quote/attrs";
import { STORY_BLOCK_ID_ATTR, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Match, Option, Order, Schema } from "effect";

const PROVENANCE_MARK = "provenance";

const byCitation = Order.combine(
  Order.mapInput(Order.string, ({ refKind }: StoryCitationRef) => refKind),
  Order.mapInput(Order.string, ({ refId }: StoryCitationRef) => refId),
);

const citationOf = ({ kind, id }: PurgeEvidenceRef): StoryCitationRef => ({
  refKind: kind,
  refId: id,
});

const attrEvidence = (node: Node) =>
  Match.value(node.type.name).pipe(
    Match.when(STORY_NODE.messageRun, () => runEvidenceRefs(node)),
    Match.when(STORY_NODE.chart, () => sourcesEvidenceRefs(node.attrs.sources)),
    Match.when(QUOTE_NODE_TYPE, () => Option.toArray(quoteEvidenceRef(node))),
    Match.whenOr("externalReference", "referenceBlock", () =>
      Option.toArray(referenceEvidenceRef(node)),
    ),
    Match.orElse(() => Array.empty<PurgeEvidenceRef>()),
  );

const markEvidence = (mark: Mark) =>
  mark.type.name === PROVENANCE_MARK
    ? sourcesEvidenceRefs(mark.attrs.sources)
    : Array.empty<PurgeEvidenceRef>();

export const blockIdOf = (node: Node) =>
  Schema.decodeUnknownOption(StoryBlockIdSchema)(node.attrs[STORY_BLOCK_ID_ATTR]);

const ownedNodes = (node: Node): ReadonlyArray<Node> => [
  node,
  ...Array.flatMap(node.children, (child) =>
    Option.isSome(blockIdOf(child)) ? Array.empty<Node>() : ownedNodes(child),
  ),
];

export const sameCitation = (left: StoryCitationRef, right: StoryCitationRef) =>
  left.refKind === right.refKind && left.refId === right.refId;

export const normalizeCitations = (refs: ReadonlyArray<StoryCitationRef>) =>
  Array.sort(Array.dedupeWith(refs, sameCitation), byCitation);

export const citationRefsOf = (block: Node) =>
  normalizeCitations(
    Array.map(
      Array.flatMap(ownedNodes(block), (node) => [
        ...attrEvidence(node),
        ...Array.flatMap(node.marks, markEvidence),
      ]),
      citationOf,
    ),
  );
