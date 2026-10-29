import type { StorySegmentGates } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { storyBlockSegments } from "@reintersect/story-doc";
import { projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Match, Option } from "effect";

export interface MarkedSpan {
  readonly start: number;
  readonly end: number;
}

export interface MarkedPart extends MarkedSpan {
  readonly nodes: Array.NonEmptyReadonlyArray<StoryNodeJson>;
  readonly group: Option.Option<number>;
}

export interface TextMarker {
  readonly label: number;
  readonly group: number;
  readonly text: string;
  readonly hidden: boolean;
}

export interface MarkedText {
  readonly span: MarkedSpan;
  readonly text: string;
  readonly ownText: string;
  readonly markers: ReadonlyArray<TextMarker>;
  readonly parts: ReadonlyArray<MarkedPart>;
  readonly blockText: string;
}

export interface MarkTextOptions {
  readonly parts: ReadonlyArray<MarkedPart>;
  readonly span: MarkedSpan;
  readonly marked: (part: MarkedPart) => boolean;
  readonly firstLabel: number;
}

export interface MarkWholeBlockOptions {
  readonly block: StoryNodeJson;
  readonly gates: StorySegmentGates;
  readonly firstLabel: number;
}

const MARKERS = /⟪(\d+)⟫/g;

export const markerToken = (label: number) => `⟪${label}⟫`;

export const markerLabels = (text: string) =>
  Array.map(Array.fromIterable(text.matchAll(MARKERS)), ([, label]) => Number(label));

export const withoutMarkers = (text: string) => text.replace(MARKERS, "");

export const markerLegend = ({ label, text, hidden }: TextMarker) =>
  Match.value({ text, hidden }).pipe(
    Match.when({ text: "" }, () => `${markerToken(label)} is private text you can't see.`),
    Match.when(
      { hidden: true },
      () => `${markerToken(label)} reads "${text}" and also holds private text you can't see.`,
    ),
    Match.orElse(() => `${markerToken(label)} reads "${text}".`),
  );

export const isOwnPart = (part: MarkedPart) => Option.isNone(part.group);

const inlineText = (node: StoryNodeJson) =>
  projectAnchorText({ type: node.type, attrs: node.attrs, text: node.text });

const nodesText = (nodes: ReadonlyArray<StoryNodeJson>) =>
  Array.join(Array.map(nodes, inlineText), "");

export const markedParts = (block: StoryNodeJson, gates: StorySegmentGates) => {
  const { segments, fixed } = storyBlockSegments(block, gates);
  const units = Array.flatMap(segments, (segment, index) => [
    ...Array.map(segment, (node) => ({ nodes: Array.of(node), group: Option.none<number>() })),
    ...Option.toArray(
      Option.map(Array.get(fixed, index), (nodes) => ({ nodes, group: Option.some(index) })),
    ),
  ]);

  return Array.mapAccum(units, 0, (offset, unit): readonly [number, MarkedPart] => {
    const end = offset + nodesText(unit.nodes).length;

    return [end, { ...unit, start: offset, end }];
  })[1];
};

export const partsText = (parts: ReadonlyArray<MarkedPart>) =>
  Array.join(
    Array.map(parts, ({ nodes }) => nodesText(nodes)),
    "",
  );

export const holdsFixedText = (block: StoryNodeJson, gates: StorySegmentGates) =>
  Array.isNonEmptyReadonlyArray(storyBlockSegments(block, gates).fixed);

const ownSlice = (part: MarkedPart, span: MarkedSpan) => {
  const from = Math.max(span.start, part.start);
  const to = Math.min(span.end, part.end);

  return to > from ? nodesText(part.nodes).slice(from - part.start, to - part.start) : "";
};

export const markText = ({ parts, span, marked, firstLabel }: MarkTextOptions) => {
  const markers = Array.map(
    Array.filterMap(parts, (part) =>
      Option.map(
        Option.filter(part.group, () => marked(part)),
        (group) => ({ group, nodes: part.nodes }),
      ),
    ),
    ({ group, nodes }, index): TextMarker => ({
      label: firstLabel + index,
      group,
      text: nodesText(nodes),
      hidden: Array.some(nodes, ({ type }) => type === STORY_NODE.hiddenInline),
    }),
  );
  const text = Array.join(
    Array.map(parts, (part) =>
      Option.match(part.group, {
        onNone: () => ownSlice(part, span),
        onSome: (group) =>
          Option.match(
            Array.findFirst(markers, (marker) => marker.group === group),
            { onNone: () => "", onSome: ({ label }) => markerToken(label) },
          ),
      }),
    ),
    "",
  );

  return {
    span,
    text,
    ownText: Array.join(
      Array.map(Array.filter(parts, isOwnPart), (part) => ownSlice(part, span)),
      "",
    ),
    markers,
    parts,
    blockText: partsText(parts),
  };
};

export const markWholeBlock = ({ block, gates, firstLabel }: MarkWholeBlockOptions) => {
  const parts = markedParts(block, gates);

  return markText({
    parts,
    span: { start: 0, end: partsText(parts).length },
    marked: () => true,
    firstLabel,
  });
};

export const markerLabelsOf = ({ markers }: Pick<MarkedText, "markers">) =>
  Array.map(markers, ({ label }) => label);
