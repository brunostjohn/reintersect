import type { ProvenanceMarks } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { DecisionCompositionSegment, DecisionMember } from "#schemas";
import type { DecisionValidationPath } from "#shared/types";
import {
  ProvenanceMarksSchema,
  personMentionNode,
  provenanceMarksEquivalence,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { DecisionReferenceError } from "#shared/referenceValidation";
import { makeDecisionValidationIssue } from "#shared/validation";
import { type MessageKinds, segmentProvenanceMarks } from "./provenance";

interface ResolveMemberOptions {
  memberId: string;
  members: HashMap.HashMap<string, DecisionMember>;
  path: DecisionValidationPath;
}

interface MentionLabelOptions {
  ambiguous: HashSet.HashSet<string>;
  member: DecisionMember;
  seen: HashSet.HashSet<string>;
}

interface RenderSegmentsOptions {
  ambiguous: HashSet.HashSet<string>;
  kinds: MessageKinds;
  members: HashMap.HashMap<string, DecisionMember>;
  seen: HashSet.HashSet<string>;
  segments: readonly DecisionCompositionSegment[];
  sources: Option.Option<
    HashMap.HashMap<
      string,
      readonly { readonly messageId: string; readonly quote: string | null }[]
    >
  >;
}

export const memberMap = (members: readonly DecisionMember[]) =>
  HashMap.fromIterable(Array.map(members, (member) => [member.memberId, member] as const));

const shortNameOf = (member: DecisionMember) => member.firstName ?? member.displayName;

export const ambiguousFirstNames = (members: readonly DecisionMember[]) => {
  const names = Array.map(members, shortNameOf);

  return HashSet.fromIterable(
    Array.filter(names, (name) => Array.filter(names, (other) => other === name).length > 1),
  );
};

const memberSegment = ({ ambiguous, member, seen }: MentionLabelOptions): JSONContent =>
  HashSet.has(seen, member.memberId) && !HashSet.has(ambiguous, shortNameOf(member))
    ? { type: "text", text: shortNameOf(member) }
    : personMentionNode(member.memberId, member.displayName);

export const normalizeSegmentSpacing = (segments: readonly DecisionCompositionSegment[]) =>
  Array.map(segments, (segment, index) => {
    if (segment.type !== "text") return segment;

    const previous = segments[index - 1];
    const next = segments[index + 1];
    const text =
      previous?.type === "member" ? segment.text.replace(/^\s+(?=[.!?,;:'’])/u, "") : segment.text;
    const needsSpaceAfterMember =
      previous?.type === "member" && text.length > 0 && !/^[\s\p{P}]/u.test(text);
    const needsSpaceBeforeMember = next?.type === "member" && !/\s$/u.test(text);
    const needsSpaceBetweenText =
      next?.type === "text" && !/\s$/u.test(text) && /^\p{L}/u.test(next.text);
    const normalizedText = `${needsSpaceAfterMember ? " " : ""}${text}${
      needsSpaceBeforeMember || needsSpaceBetweenText ? " " : ""
    }`;

    if (normalizedText === segment.text) {
      return segment;
    }

    return {
      ...segment,
      text: normalizedText,
    };
  });

export const resolveMember = Effect.fn("decision.render.resolveMember")(function* ({
  memberId,
  members,
  path,
}: ResolveMemberOptions) {
  return yield* HashMap.get(members, memberId).pipe(
    Option.match({
      onNone: () =>
        Effect.fail(
          new DecisionReferenceError({
            issue: makeDecisionValidationIssue({
              code: "unknown_reference",
              path,
              message: "Unknown reference",
            }),
          }),
        ),
      onSome: Effect.succeed,
    }),
  );
});

const decodeRenderedMarks = Schema.decodeUnknownOption(ProvenanceMarksSchema);
const sameMarks = (left: JSONContent, right: JSONContent) =>
  Option.all([decodeRenderedMarks(left.marks ?? []), decodeRenderedMarks(right.marks ?? [])]).pipe(
    Option.exists(([leftMarks, rightMarks]) => provenanceMarksEquivalence(leftMarks, rightMarks)),
  );

const mergeAdjacentText = (content: readonly JSONContent[]) =>
  Array.reduce(content, Array.empty<JSONContent>(), (merged, node) =>
    pipe(
      Array.last(merged),
      Option.filter(
        (previous) => previous.type === "text" && node.type === "text" && sameMarks(previous, node),
      ),
      Option.match({
        onNone: () => Array.append(merged, node),
        onSome: (previous) =>
          Array.append(Array.dropRight(merged, 1), {
            ...previous,
            text: `${previous.text ?? ""}${node.text ?? ""}`,
          }),
      }),
    ),
  );

export const renderSegments = Effect.fn("decision.render.segments")(function* (
  options: RenderSegmentsOptions,
) {
  const marksOf = (segment: DecisionCompositionSegment): ProvenanceMarks =>
    segment.type !== "text"
      ? []
      : Option.match(options.sources, {
          onNone: (): ProvenanceMarks => [],
          onSome: (sources) => segmentProvenanceMarks(segment, sources, options.kinds),
        });
  const inheritedMarks = (index: number): ProvenanceMarks =>
    pipe(
      [...options.segments.slice(index + 1), ...Array.reverse(options.segments.slice(0, index))],
      Array.findFirst((neighbour) => neighbour.type === "text"),
      Option.map(marksOf),
      Option.getOrElse((): ProvenanceMarks => []),
    );
  const planned = Array.map(options.segments, (segment, index) => ({
    marks: segment.type === "text" ? marksOf(segment) : inheritedMarks(index),
    segment,
  }));
  const rendered = yield* Effect.reduce(
    planned,
    { content: Array.empty<JSONContent>(), seen: options.seen },
    (accumulator, { marks, segment }) => {
      const withMarks = (node: JSONContent) =>
        marks.length === 0 || node.type !== "text" ? node : { ...node, marks };

      if (segment.type === "text") {
        return Effect.succeed({
          ...accumulator,
          content: [...accumulator.content, withMarks({ type: "text", text: segment.text })],
        });
      }

      return resolveMember({
        memberId: segment.memberId,
        members: options.members,
        path: ["composition", "memberId"],
      }).pipe(
        Effect.map((member) => ({
          content: [
            ...accumulator.content,
            withMarks(
              memberSegment({ ambiguous: options.ambiguous, member, seen: accumulator.seen }),
            ),
          ],
          seen: HashSet.add(accumulator.seen, member.memberId),
        })),
      );
    },
  );

  return { ...rendered, content: mergeAdjacentText(rendered.content) };
});
