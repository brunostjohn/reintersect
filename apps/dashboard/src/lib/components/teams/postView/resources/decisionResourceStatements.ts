import type { JSONContent } from "@tiptap/core";
import type { DecisionResourceSegment, DecisionResourceStatement } from "./types";
import { decodeProvenanceAttrs, projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { buildAnchorTextIndex } from "@reintersect/tiptap-svelte";
import { Array, Either, HashMap, Option } from "effect";

interface SegmentOptions {
  readonly node: JSONContent;
  readonly parent?: string;
  readonly content?: JSONContent;
}

const segments = ({
  node,
  parent = "",
  content = node,
}: SegmentOptions): readonly DecisionResourceSegment[] => {
  const sources =
    Either.getOrNull(
      decodeProvenanceAttrs(node.marks?.find((mark) => mark.type === "provenance")?.attrs),
    )?.sources ?? [];

  return node.content
    ? node.content.flatMap((child, index) =>
        segments({ node: child, parent: `${parent}/${index}`, content: node }),
      )
    : [
        {
          content,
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
    const sources = first.sources.filter((source) => source.kind === "resource");
    const text = positioned
      .slice(first.index, group[group.length - 1].index + 1)
      .map((segment) => segment.text)
      .join("");

    return sources.length > 0 && text.trim() !== ""
      ? [
          {
            content: first.content,
            sourcesKey: first.sourcesKey,
            offset: first.offset,
            text,
            sources,
          },
        ]
      : [];
  });
};

export const navigateToDecisionStatement = (
  container: HTMLElement,
  statement: DecisionResourceStatement,
) => {
  const index = buildAnchorTextIndex(container);
  const matching = Array.fromIterable(
    container.querySelectorAll<HTMLElement>("[data-provenance-sources]"),
  ).filter((element) => element.getAttribute("data-provenance-sources") === statement.sourcesKey);
  const [, ranges] = Array.mapAccum(matching, 0, (offset, element) => {
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    const position = index.offsetsFromRange(range);
    const length = position === null ? 0 : position.end - position.start;

    return [offset + length, { element, start: offset, end: offset + length }];
  });
  const target = ranges.find(
    ({ start, end }) => statement.offset >= start && statement.offset < end,
  )?.element;

  if (!target) return false;

  for (const details of container.querySelectorAll<HTMLDetailsElement>("details:not([open])")) {
    if (details.contains(target)) details.open = true;
  }

  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.scrollIntoView({ block: "center", behavior: "instant" });
  target.focus({ preventScroll: true });
  return true;
};
