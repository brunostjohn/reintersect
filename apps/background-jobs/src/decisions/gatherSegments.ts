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
  readonly connectedCircle: boolean;
  readonly memberIds: HashSet.HashSet<string>;
  readonly references: HashMap.HashMap<string, DecisionObjectReference>;
  readonly resourceRefByUrl: HashMap.HashMap<string, string>;
  readonly segments: readonly ProjectedSegment[];
}

const CONNECTED_MENTION_LABELS: Readonly<Partial<Record<MentionAttrs["itemType"], string>>> = {
  post: "a conversation",
  circle: "a circle",
  agentConversation: "a chat",
};

interface ResourceSegmentOptions {
  readonly attrs: ExternalReferenceAttrs;
  readonly connectedCircle: boolean;
  readonly resourceRefByUrl: HashMap.HashMap<string, string>;
}

const resourceSegment = ({
  attrs,
  connectedCircle,
  resourceRefByUrl,
}: ResourceSegmentOptions): DecisionContentSegment =>
  Option.match(HashMap.get(resourceRefByUrl, attrs.url), {
    onNone: () => ({
      type: "text",
      text: externalReferenceText(
        connectedCircle && attrs.provider === "reintersect" ? { ...attrs, title: null } : attrs,
      ),
    }),
    onSome: (referenceId) => ({ type: "reference", kind: "resource", referenceId }),
  });

const mentionFallbackText = (attrs: MentionAttrs, connectedCircle: boolean) =>
  pipe(
    Option.fromNullable(CONNECTED_MENTION_LABELS[attrs.itemType]),
    Option.filter(() => connectedCircle),
    Option.getOrElse(() => `@${attrs.text ?? "mention"}`),
  );

const mentionSegment = (
  {
    connectedCircle,
    memberIds,
    references,
  }: Pick<DecisionSegmentsOptions, "connectedCircle" | "memberIds" | "references">,
  attrs: MentionAttrs,
): Option.Option<DecisionContentSegment> => {
  if (attrs.itemType === "person") {
    return HashSet.has(memberIds, attrs.id)
      ? Option.some({ type: "personMention", memberId: attrs.id })
      : Option.none();
  }

  const objectKind = attrs.itemType;
  const fallback = Option.some({
    type: "text" as const,
    text: mentionFallbackText(attrs, connectedCircle),
  });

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
  connectedCircle,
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
          resourceSegment({ attrs, connectedCircle, resourceRefByUrl }),
        ]),
        Match.when({ type: "mention" }, ({ attrs }) =>
          Option.toArray(mentionSegment({ connectedCircle, memberIds, references }, attrs)),
        ),
        Match.exhaustive,
      ),
    ),
    mergeTextSegments,
  );

  return mapped.length === 0 ? ([{ type: "text", text: "(no written content)" }] as const) : mapped;
};
