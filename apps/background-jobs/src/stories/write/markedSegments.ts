import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { MarkedPart, MarkedSpan, MarkedText, TextMarker } from "#stories/write/markedText";
import { Array, Data, Equivalence, Option, pipe } from "effect";

type MarkedPiece = Data.TaggedEnum<{
  Own: { readonly node: StoryNodeJson };
  Fixed: { readonly group: number };
}>;

const MarkedPiece = Data.taggedEnum<MarkedPiece>();

interface SegmentRun {
  readonly segments: Array.NonEmptyReadonlyArray<ReadonlyArray<StoryNodeJson>>;
  readonly groups: ReadonlyArray<number>;
}

export interface RebuildSegmentsOptions {
  readonly marked: MarkedText;
  readonly runs: ReadonlyArray<StoryNodeJson>;
}

const MARKER_SPLIT = /(⟪\d+⟫)/;

const MARKER_LABEL = /^⟪(\d+)⟫$/;

const sameGroups = Array.getEquivalence(Equivalence.number);

const sliceRun = (part: MarkedPart, span: MarkedSpan) => {
  const node = Array.headNonEmpty(part.nodes);
  const from = Math.max(span.start, part.start);
  const to = Math.min(span.end, part.end);
  const text = (node.text ?? "").slice(from - part.start, to - part.start);

  return Option.filter(
    Option.some<StoryNodeJson>({ ...node, text }),
    () => to > from && text !== "",
  );
};

const ownBefore = (part: MarkedPart, span: MarkedSpan) =>
  Array.headNonEmpty(part.nodes).type === "text"
    ? sliceRun(part, { start: part.start, end: Math.min(part.end, span.start) })
    : Option.liftPredicate(Array.headNonEmpty(part.nodes), () => part.end <= span.start);

const ownAfter = (part: MarkedPart, span: MarkedSpan) =>
  Array.headNonEmpty(part.nodes).type === "text"
    ? sliceRun(part, { start: Math.max(part.start, span.end), end: part.end })
    : Option.liftPredicate(Array.headNonEmpty(part.nodes), () => part.start >= span.end);

const beforePiece = (part: MarkedPart, span: MarkedSpan) =>
  Option.match(part.group, {
    onNone: () =>
      Option.map(ownBefore(part, span), (node): MarkedPiece => MarkedPiece.Own({ node })),
    onSome: (group) =>
      Option.filter(
        Option.some<MarkedPiece>(MarkedPiece.Fixed({ group })),
        () => part.end <= span.start,
      ),
  });

const afterPiece = (part: MarkedPart, span: MarkedSpan) =>
  Option.match(part.group, {
    onNone: () =>
      Option.map(ownAfter(part, span), (node): MarkedPiece => MarkedPiece.Own({ node })),
    onSome: (group) =>
      Option.filter(
        Option.some<MarkedPiece>(MarkedPiece.Fixed({ group })),
        () => part.start >= span.end,
      ),
  });

const markerPiece = (markers: ReadonlyArray<TextMarker>, token: string) =>
  pipe(
    Option.fromNullable(MARKER_LABEL.exec(token)),
    Option.flatMap(([, label]) =>
      Array.findFirst(markers, (marker) => marker.label === Number(label)),
    ),
    Option.map(({ group }): MarkedPiece => MarkedPiece.Fixed({ group })),
  );

const tokenPiece = (markers: ReadonlyArray<TextMarker>, node: StoryNodeJson, token: string) =>
  MARKER_LABEL.test(token)
    ? markerPiece(markers, token)
    : Option.some<MarkedPiece>(MarkedPiece.Own({ node: { ...node, text: token } }));

const runPieces = (markers: ReadonlyArray<TextMarker>, node: StoryNodeJson) =>
  node.type === "text"
    ? Option.all(
        Array.map(
          Array.filter((node.text ?? "").split(MARKER_SPLIT), (token) => token !== ""),
          (token) => tokenPiece(markers, node, token),
        ),
      )
    : Option.some(Array.of<MarkedPiece>(MarkedPiece.Own({ node })));

const segmentRun = (pieces: ReadonlyArray<MarkedPiece>) =>
  Array.reduce<MarkedPiece, SegmentRun>(pieces, { segments: [[]], groups: [] }, (run, piece) =>
    MarkedPiece.$match(piece, {
      Own: ({ node }) => ({
        ...run,
        segments: Array.modifyNonEmptyLast(run.segments, (last) => Array.append(last, node)),
      }),
      Fixed: ({ group }) => ({
        segments: Array.append(run.segments, Array.empty<StoryNodeJson>()),
        groups: Array.append(run.groups, group),
      }),
    }),
  );

export const rebuildSegments = ({ marked, runs }: RebuildSegmentsOptions) => {
  const { parts, span, markers } = marked;
  const outside = Array.filter(
    parts,
    (part) =>
      !Option.exists(part.group, (group) =>
        Array.some(markers, (marker) => marker.group === group),
      ),
  );

  return pipe(
    Option.all(Array.map(runs, (node) => runPieces(markers, node))),
    Option.map((middle) =>
      segmentRun([
        ...Array.filterMap(outside, (part) => beforePiece(part, span)),
        ...Array.flatten(middle),
        ...Array.filterMap(outside, (part) => afterPiece(part, span)),
      ]),
    ),
    Option.filter(({ groups }) =>
      sameGroups(
        groups,
        Array.filterMap(parts, ({ group }) => group),
      ),
    ),
    Option.map(({ segments }) => segments),
  );
};
