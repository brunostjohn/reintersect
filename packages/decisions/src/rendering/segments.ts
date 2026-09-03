import type { ProvenanceMarks } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { DecisionCompositionSegment, DecisionMember } from "#schemas";
import type { DecisionValidationPath } from "#shared/types";
import type { PreparedDecisionRender } from "./types";
import {
  ProvenanceMarksSchema,
  personMentionNode,
  provenanceMark,
  provenanceMarksEquivalence,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashSet, Option, pipe, Schema } from "effect";
import { decisionEvidenceRefKey } from "#composition/evidenceReference";
import { DecisionReferenceError } from "#shared/referenceValidation";
import { makeDecisionValidationIssue } from "#shared/validation";
import { shortMemberName } from "./members";

interface ResolveMemberOptions {
  context: PreparedDecisionRender;
  memberId: string;
  path: DecisionValidationPath;
}

interface MentionLabelOptions {
  context: PreparedDecisionRender;
  member: DecisionMember;
  seenMembers: HashSet.HashSet<string>;
}

interface RenderSegmentsOptions {
  attachProvenance: boolean;
  context: PreparedDecisionRender;
  path: DecisionValidationPath;
  seenMembers: HashSet.HashSet<string>;
  segments: readonly DecisionCompositionSegment[];
}

const memberSegment = ({ context, member, seenMembers }: MentionLabelOptions): JSONContent =>
  HashSet.has(seenMembers, member.memberId) &&
  !HashSet.has(context.ambiguousMemberNames, shortMemberName(member))
    ? { type: "text", text: shortMemberName(member) }
    : personMentionNode(member.memberId, member.displayName);

interface AttributedMember {
  readonly label: string;
  readonly member: DecisionMember;
}

const memberLabel = (member: DecisionMember, text: string) => {
  const boundary = text.slice(member.displayName.length, member.displayName.length + 1);

  return text.startsWith(member.displayName) && (boundary === "" || /^[\s\p{P}]$/u.test(boundary))
    ? Option.some(member.displayName)
    : Option.none();
};

const attributedMember = (
  context: PreparedDecisionRender,
  segment: Extract<DecisionCompositionSegment, { type: "text" }>,
): Option.Option<AttributedMember> => {
  const contributors = pipe(
    segment.evidence,
    Array.flatMap((reference) =>
      pipe(
        context.graph.nodes.get(decisionEvidenceRefKey(reference)),
        Option.map((node) => node.value.contributors),
        Option.getOrElse(() => []),
      ),
    ),
    Array.dedupeWith((left, right) => left.memberId === right.memberId),
  );

  return pipe(
    contributors,
    Array.filterMap((contributor) =>
      pipe(
        context.graph.members.get(contributor.memberId),
        Option.flatMap((member) =>
          pipe(
            memberLabel(member, segment.text),
            Option.map((label) => ({ label, member })),
          ),
        ),
      ),
    ),
    (matches) => (matches.length === 1 ? Option.fromNullable(matches[0]) : Option.none()),
  );
};

const isSentenceLeading = (segments: readonly DecisionCompositionSegment[], index: number) =>
  pipe(
    Array.last(segments.slice(0, index)),
    Option.match({
      onNone: () => true,
      onSome: (previous) =>
        previous.type === "text" && /[.!?](?:(?:"|'|\)|\]))*\s*$/u.test(previous.text),
    }),
  );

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
  context,
  memberId,
  path,
}: ResolveMemberOptions) {
  return yield* context.graph.members.get(memberId).pipe(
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

const connectsAttributedMembers = (
  segments: readonly DecisionCompositionSegment[],
  index: number,
) => {
  const segment = segments[index];

  return (
    segment?.type === "text" &&
    segment.evidence.length === 0 &&
    segments[index - 1]?.type === "member" &&
    segments[index + 1]?.type === "member"
  );
};

export const renderSegments = Effect.fn("decision.render.segments")(function* (
  options: RenderSegmentsOptions,
) {
  const resolved = yield* Effect.forEach(options.segments, (segment, index) =>
    segment.type === "text"
      ? options.context.provenance.marksForReferences({
          path: [...options.path, index, "evidence"],
          references: segment.evidence,
        })
      : Effect.succeed(provenanceMark([])),
  ).pipe(
    Effect.map((marks) =>
      Array.zipWith(options.segments, marks, (segment, itemMarks) => ({
        marks: options.attachProvenance ? itemMarks : provenanceMark([]),
        segment,
      })),
    ),
  );
  const inheritedMarks = (index: number): ProvenanceMarks =>
    pipe(
      [...resolved.slice(index + 1), ...Array.reverse(resolved.slice(0, index))],
      Array.findFirst((neighbour) => neighbour.segment.type === "text"),
      Option.map((neighbour) => neighbour.marks),
      Option.getOrElse(() => provenanceMark([])),
    );
  const planned = Array.map(resolved, (item, index) => ({
    ...item,
    index,
    marks:
      item.segment.type === "member" || connectsAttributedMembers(options.segments, index)
        ? inheritedMarks(index)
        : item.marks,
  }));
  const rendered = yield* Effect.reduce(
    planned,
    { content: Array.empty<JSONContent>(), seenMembers: options.seenMembers },
    (accumulator, { index, marks, segment }) => {
      const withMarks = (node: JSONContent) =>
        marks.length === 0 || node.type !== "text" ? node : { ...node, marks };

      if (segment.type === "text") {
        const promotable = isSentenceLeading(options.segments, index)
          ? attributedMember(options.context, segment)
          : Option.none();

        return Effect.succeed(
          pipe(
            promotable,
            Option.match({
              onNone: () => ({
                ...accumulator,
                content: [...accumulator.content, withMarks({ type: "text", text: segment.text })],
              }),
              onSome: ({ label, member }) => ({
                content: [
                  ...accumulator.content,
                  withMarks(
                    memberSegment({
                      context: options.context,
                      member,
                      seenMembers: accumulator.seenMembers,
                    }),
                  ),
                  ...(segment.text.length === label.length
                    ? []
                    : [withMarks({ type: "text", text: segment.text.slice(label.length) })]),
                ],
                seenMembers: HashSet.add(accumulator.seenMembers, member.memberId),
              }),
            }),
          ),
        );
      }

      return resolveMember({
        context: options.context,
        memberId: segment.memberId,
        path: [...options.path, index, "memberId"],
      }).pipe(
        Effect.map((member) => ({
          content: [
            ...accumulator.content,
            ...(options.segments[index - 1]?.type === "member"
              ? [{ type: "text", text: ", " } satisfies JSONContent]
              : []),
            withMarks(
              memberSegment({
                context: options.context,
                member,
                seenMembers: accumulator.seenMembers,
              }),
            ),
          ],
          seenMembers: HashSet.add(accumulator.seenMembers, member.memberId),
        })),
      );
    },
  );

  return { ...rendered, content: mergeAdjacentText(rendered.content) };
});
