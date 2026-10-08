import type { ProvenanceResourceSource, ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { decodeProvenanceAttrs, projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { Array, Either, HashMap, Option } from "effect";

export interface DecisionResourceStatement {
  readonly sourcesKey: string;
  readonly offset: number;
  readonly text: string;
  readonly sources: readonly ProvenanceResourceSource[];
}

interface Segment {
  readonly inlineReference: boolean;
  readonly text: string;
  readonly sources: readonly ProvenanceSource[];
  readonly sourcesKey: string;
  readonly parent: string;
}

interface SegmentOptions {
  readonly node: JSONContent;
  readonly parent?: string;
}

const isResourceSource = (source: ProvenanceSource): source is ProvenanceResourceSource =>
  source.kind === "resource";

const segments = ({ node, parent = "" }: SegmentOptions): readonly Segment[] => {
  const sources =
    Either.getOrNull(
      decodeProvenanceAttrs(node.marks?.find((mark) => mark.type === "provenance")?.attrs),
    )?.sources ?? [];

  if (node.content) {
    return node.content.flatMap((child, index) =>
      segments({ node: child, parent: `${parent}/${index}` }),
    );
  }

  return [
    {
      inlineReference: node.type === "externalReference" || node.type === "mention",
      text: projectAnchorText(node),
      sources,
      sourcesKey: JSON.stringify(sources),
      parent: parent.slice(0, parent.lastIndexOf("/")),
    },
  ];
};

export const decisionResourceStatements = (
  document: JSONContent,
): readonly DecisionResourceStatement[] => {
  const [, positioned] = Array.mapAccum(
    segments({ node: document }),
    HashMap.empty<string, number>(),
    (offsets, segment, index) => {
      const offset = Option.getOrElse(HashMap.get(offsets, segment.sourcesKey), () => 0);

      return [
        HashMap.set(offsets, segment.sourcesKey, offset + segment.text.length),
        { ...segment, offset, index },
      ];
    },
  );

  const statementSegments = positioned.filter(
    (segment) => !segment.inlineReference || segment.sources.length > 0,
  );

  if (!Array.isNonEmptyArray(statementSegments)) return [];

  return Array.groupWith(
    statementSegments,
    (left, right) => left.sourcesKey === right.sourcesKey && left.parent === right.parent,
  ).flatMap((group) => {
    const [first] = group;
    const sources = first.sources.filter(isResourceSource);
    const text = positioned
      .slice(first.index, group[group.length - 1].index + 1)
      .map((segment) => segment.text)
      .join("");

    return sources.length > 0 && text.trim() !== ""
      ? [{ sourcesKey: first.sourcesKey, offset: first.offset, text, sources }]
      : [];
  });
};
