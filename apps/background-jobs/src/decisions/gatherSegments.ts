import type { DecisionContentSegment, DecisionObjectReference } from "@reintersect/decisions";
import type { ExternalReferenceAttrs, MentionAttrs } from "@reintersect/tiptap/isomorphic";
import type { ProjectedSegment } from "@reintersect/tiptap/isomorphic/projection";
import { decisionObjectReferenceKey } from "@reintersect/decisions";
import { externalReferenceText } from "@reintersect/tiptap/isomorphic";
import { Array, HashMap, HashSet, Match, Option, pipe } from "effect";

const mergeTextSegments = (segments: readonly DecisionContentSegment[]) =>
  Array.reduce(segments, [] as readonly DecisionContentSegment[], (merged, segment) => {
    const previous = Array.last(merged);
    if (segment.type !== "text" || Option.isNone(previous) || previous.value.type !== "text") {
      return [...merged, segment];
    }

    return [
      ...Array.dropRight(merged, 1),
      { type: "text" as const, text: `${previous.value.text}${segment.text}` },
    ];
  });

interface DecisionSegmentsOptions {
  readonly memberIds: HashSet.HashSet<string>;
  readonly references: HashMap.HashMap<string, DecisionObjectReference>;
  readonly resourceRefByUrl: HashMap.HashMap<string, string>;
  readonly segments: readonly ProjectedSegment[];
}

const resourceSegment = (
  resourceRefByUrl: HashMap.HashMap<string, string>,
  attrs: ExternalReferenceAttrs,
): DecisionContentSegment =>
  Option.match(HashMap.get(resourceRefByUrl, attrs.url), {
    onNone: () => ({ type: "text", text: externalReferenceText(attrs) }),
    onSome: (referenceId) => ({ type: "reference", kind: "resource", referenceId }),
  });

const mentionSegment = (
  { memberIds, references }: Pick<DecisionSegmentsOptions, "memberIds" | "references">,
  attrs: MentionAttrs,
): Option.Option<DecisionContentSegment> => {
  if (attrs.itemType === "person") {
    return HashSet.has(memberIds, attrs.id)
      ? Option.some({ type: "personMention", memberId: attrs.id })
      : Option.none();
  }

  const objectKind = attrs.itemType;
  const fallback = Option.some({ type: "text" as const, text: `@${attrs.text ?? "mention"}` });

  if (objectKind !== "circle" && objectKind !== "post") return fallback;

  return HashMap.has(
    references,
    decisionObjectReferenceKey({ kind: objectKind, referenceId: attrs.id }),
  )
    ? Option.some({ type: "reference", kind: objectKind, referenceId: attrs.id })
    : fallback;
};

const textSegment = (text: string): Option.Option<DecisionContentSegment> => {
  const collapsed = text.replace(/\n{3,}/g, "\n\n");

  return collapsed.length === 0 ? Option.none() : Option.some({ type: "text", text: collapsed });
};

export const decisionSegments = ({
  memberIds,
  references,
  resourceRefByUrl,
  segments,
}: DecisionSegmentsOptions) => {
  const mapped = pipe(
    segments,
    Array.flatMap((segment) =>
      Match.value(segment).pipe(
        Match.when({ type: "text" }, ({ text, href }) => [
          ...Option.toArray(textSegment(text)),
          ...pipe(
            Option.fromNullable(href),
            Option.flatMap((url) => HashMap.get(resourceRefByUrl, url)),
            Option.map((referenceId): readonly DecisionContentSegment[] => [
              { type: "text", text: " " },
              { type: "reference", kind: "resource", referenceId },
            ]),
            Option.getOrElse(() => []),
          ),
        ]),
        Match.when({ type: "externalReference" }, ({ attrs }) => [
          resourceSegment(resourceRefByUrl, attrs),
        ]),
        Match.when({ type: "mention" }, ({ attrs }) =>
          Option.toArray(mentionSegment({ memberIds, references }, attrs)),
        ),
        Match.exhaustive,
      ),
    ),
    mergeTextSegments,
  );

  return mapped.length === 0 ? ([{ type: "text", text: "(no written content)" }] as const) : mapped;
};
