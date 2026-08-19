import type { JSONContent } from "@tiptap/core";
import type { ProvenanceMarks } from "./provenance";
import type {
  DecidedDecisionExtraction,
  DecisionComposition,
  DecisionCompositionSegment,
  DecisionConversation,
  DecisionMember,
} from "./schemas";
import type { DecisionExtractionShapeError } from "./validationError";
import { Array, Effect, HashMap, HashSet, Option, pipe, Schema, String } from "effect";
import { isAlternativeOption } from "./compositionProjection";
import { evidenceRefKey, normalizeDecisionComposition } from "./compositionValidation";
import { ProvenanceMarksSchema, provenanceMarksEquivalence } from "./provenance";
import { DecisionReferenceError } from "./referenceValidation";

interface ResolveMemberOptions {
  memberId: string;
  members: HashMap.HashMap<string, DecisionMember>;
  field: string;
}

const memberMap = (members: readonly DecisionMember[]) =>
  HashMap.fromIterable(Array.map(members, (member) => [member.memberId, member] as const));

const shortNameOf = (member: DecisionMember) => member.firstName ?? member.displayName;

const ambiguousFirstNames = (members: readonly DecisionMember[]) => {
  const names = Array.map(members, shortNameOf);

  return HashSet.fromIterable(
    Array.filter(names, (name) => Array.filter(names, (other) => other === name).length > 1),
  );
};

interface MentionLabelOptions {
  ambiguous: HashSet.HashSet<string>;
  member: DecisionMember;
  seen: HashSet.HashSet<string>;
}

/**
 * A member is introduced once as a mention chip, then referred to by first name as plain text.
 * Plain text also lets a possessive sit flush against the name, which a chip's padding prevents.
 */
const memberSegment = ({ ambiguous, member, seen }: MentionLabelOptions): JSONContent =>
  HashSet.has(seen, member.memberId) && !HashSet.has(ambiguous, shortNameOf(member))
    ? { type: "text", text: shortNameOf(member) }
    : {
        type: "mention",
        attrs: { id: member.memberId, text: member.displayName, itemType: "person" },
      };

type MessageKinds = HashMap.HashMap<string, "post" | "reply">;

const sourcesMark = (
  sources: readonly { readonly messageId: string; readonly quote: string | null }[],
  kinds: MessageKinds,
): ProvenanceMarks =>
  sources.length === 0
    ? []
    : [
        {
          type: "provenance",
          attrs: {
            sources: Array.map(sources, (source) => ({
              kind: Option.getOrElse(HashMap.get(kinds, source.messageId), () => "reply" as const),
              ref: source.messageId,
              quote: source.quote,
            })),
          },
        },
      ];

const extractionSourceMap = (extraction: DecidedDecisionExtraction) =>
  HashMap.fromIterable([
    [
      evidenceRefKey({ type: "decision", id: extraction.decision.id }),
      extraction.decision.sources,
    ] as const,
    ...Array.map(
      extraction.goals,
      (node) => [evidenceRefKey({ type: "goal", id: node.id }), node.sources] as const,
    ),
    ...Array.map(
      extraction.evidence,
      (node) => [evidenceRefKey({ type: "evidence", id: node.id }), node.sources] as const,
    ),
    ...Array.map(
      extraction.options,
      (node) => [evidenceRefKey({ type: "option", id: node.id }), node.sources] as const,
    ),
    ...Array.map(
      extraction.unresolvedQuestions,
      (node) =>
        [evidenceRefKey({ type: "unresolved_question", id: node.id }), node.sources] as const,
    ),
  ]);

const provenanceMark = (
  segment: Extract<DecisionCompositionSegment, { type: "text" }>,
  sources: HashMap.HashMap<
    string,
    readonly { readonly messageId: string; readonly quote: string | null }[]
  >,
  kinds: MessageKinds,
): ProvenanceMarks => {
  const cited = pipe(
    segment.evidence,
    Array.flatMap((ref) => Option.getOrElse(HashMap.get(sources, evidenceRefKey(ref)), () => [])),
    Array.dedupeWith(
      (left, right) => left.messageId === right.messageId && left.quote === right.quote,
    ),
  );

  return sourcesMark(cited, kinds);
};

const normalizeSegmentSpacing = (segments: readonly DecisionCompositionSegment[]) =>
  Array.map(segments, (segment, index) => {
    if (segment.type !== "text") return segment;

    const previous = segments[index - 1];
    const next = segments[index + 1];
    const text =
      previous?.type === "member" ? segment.text.replace(/^\s+(?=[.!?,;:'’])/u, "") : segment.text;
    const needsSpaceBeforeMember = next?.type === "member" && !/\s$/u.test(text);
    const needsSpaceBetweenText =
      next?.type === "text" && !/\s$/u.test(text) && /^\p{L}/u.test(next.text);

    if (!(needsSpaceBeforeMember || needsSpaceBetweenText) && text === segment.text) {
      return segment;
    }

    return {
      ...segment,
      text: needsSpaceBeforeMember || needsSpaceBetweenText ? `${text} ` : text,
    };
  });

const resolveMember = Effect.fn("decision.render.resolveMember")(function* ({
  memberId,
  members,
  field,
}: ResolveMemberOptions) {
  return yield* HashMap.get(members, memberId).pipe(
    Option.match({
      onNone: () => Effect.fail(new DecisionReferenceError({ field, value: memberId })),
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

interface RenderSegmentsOptions {
  ambiguous: HashSet.HashSet<string>;
  kinds: MessageKinds;
  members: HashMap.HashMap<string, DecisionMember>;
  seen: HashSet.HashSet<string>;
  segments: readonly DecisionCompositionSegment[];
  /** Omitted for the summary, which restates claims cited in context; citing it twice is noise. */
  sources: Option.Option<
    HashMap.HashMap<
      string,
      readonly { readonly messageId: string; readonly quote: string | null }[]
    >
  >;
}

const renderSegments = Effect.fn("decision.render.segments")(function* (
  options: RenderSegmentsOptions,
) {
  const marksOf = (segment: DecisionCompositionSegment): ProvenanceMarks =>
    segment.type !== "text"
      ? []
      : Option.match(options.sources, {
          onNone: (): ProvenanceMarks => [],
          onSome: (sources) => provenanceMark(segment, sources, options.kinds),
        });

  /**
   * A member rendered as plain text is part of the sentence around it, so it carries that
   * sentence's provenance. Without this the citation underline would begin mid-sentence.
   */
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
        field: "composition.memberId",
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

const paragraph = (content: readonly JSONContent[]): JSONContent => ({
  type: "paragraph",
  content: Array.fromIterable(content),
});
const list = (items: readonly (readonly JSONContent[])[]): JSONContent => ({
  type: "bulletList",
  content: Array.map(items, (content) => ({ type: "listItem", content: [paragraph(content)] })),
});
interface DetailsOptions {
  title: string;
  content: readonly JSONContent[];
}

const details = ({ title, content }: DetailsOptions): JSONContent => ({
  type: "details",
  attrs: { open: false },
  content: [
    { type: "detailsSummary", content: [{ type: "text", text: title }] },
    { type: "detailsContent", content: Array.fromIterable(content) },
  ],
});

interface ActionItemContentOptions {
  kinds: MessageKinds;
  item: DecidedDecisionExtraction["actionItems"][number];
  members: HashMap.HashMap<string, DecisionMember>;
  seen: HashSet.HashSet<string>;
}

const actionItemContent = Effect.fn("decision.render.actionItem")(function* (
  options: ActionItemContentOptions,
) {
  const member = yield* resolveMember({
    memberId: options.item.ownerMemberId,
    members: options.members,
    field: `${options.item.id}.ownerMemberId`,
  });

  return {
    content: [
      {
        type: "mention",
        attrs: { id: member.memberId, text: member.displayName, itemType: "person" },
      },
      {
        type: "text",
        text: ` will ${options.item.statement}`,
        marks: sourcesMark(options.item.ownershipSources, options.kinds),
      },
    ],
    seen: HashSet.add(options.seen, member.memberId),
  };
});

export const renderDecisionDocument = Effect.fn("decision.render")(function* (
  extraction: DecidedDecisionExtraction,
  composition: DecisionComposition,
  conversation?: Pick<DecisionConversation, "messages">,
): Effect.fn.Return<JSONContent, DecisionReferenceError | DecisionExtractionShapeError> {
  const validatedComposition = yield* normalizeDecisionComposition(extraction, composition);
  const members = memberMap(extraction.members);
  const messageKinds: MessageKinds = HashMap.fromIterable(
    Array.map(
      conversation?.messages ?? [],
      (message) => [message.messageId, message.kind] as const,
    ),
  );
  const summarySegments = normalizeSegmentSpacing(validatedComposition.summary);
  const contextSections = Array.map(validatedComposition.context, (section) => ({
    ...section,
    content: normalizeSegmentSpacing(section.content),
  }));
  const ambiguous = ambiguousFirstNames(extraction.members);
  const sources = extractionSourceMap(extraction);
  const summary = yield* renderSegments({
    ambiguous,
    kinds: messageKinds,
    members,
    seen: HashSet.empty<string>(),
    segments: summarySegments,
    sources: Option.none(),
  });
  const actionsRendered = yield* Effect.reduce(
    extraction.actionItems,
    { items: Array.empty<readonly JSONContent[]>(), seen: summary.seen },
    (accumulator, item) =>
      actionItemContent({ item, kinds: messageKinds, members, seen: accumulator.seen }).pipe(
        Effect.map((rendered) => ({
          items: [...accumulator.items, rendered.content],
          seen: rendered.seen,
        })),
      ),
  );
  const contextRendered = yield* Effect.reduce(
    contextSections,
    {
      sections: Array.empty<{ title: string; content: readonly JSONContent[] }>(),
      seen: actionsRendered.seen,
    },
    (accumulator, section) =>
      renderSegments({
        ambiguous,
        kinds: messageKinds,
        members,
        seen: accumulator.seen,
        segments: section.content,
        sources: Option.some(sources),
      }).pipe(
        Effect.map((rendered) => ({
          sections: [...accumulator.sections, { title: section.title, content: rendered.content }],
          seen: rendered.seen,
        })),
      ),
  );
  const summaryContent = summary.content;
  const contextContent = contextRendered.sections;
  const context = Array.flatMap(contextContent, (section) => [
    {
      type: "heading",
      attrs: { level: 3 },
      content: [{ type: "text", text: section.title }],
    },
    paragraph(section.content),
  ]);
  const alternatives = Array.filter(extraction.options, isAlternativeOption);
  const alternativeContent =
    alternatives.length === 0
      ? []
      : [
          {
            type: "heading",
            attrs: { level: 3 },
            content: [{ type: "text", text: "Alternatives considered" }],
          },
          list(
            Array.map(alternatives, (option) => {
              const cited = sourcesMark(option.sources, messageKinds);

              return [
                {
                  type: "text",
                  marks: [{ type: "bold" }],
                  text: String.capitalize(option.disposition),
                },
                { type: "text", text: ` ${option.statement}`, marks: cited },
                ...(option.dispositionReason === null
                  ? []
                  : [
                      {
                        type: "text",
                        marks: [
                          { type: "italic" },
                          ...sourcesMark(option.dispositionSources, messageKinds),
                        ],
                        text: ` ${option.dispositionReason}`,
                      },
                    ]),
              ];
            }),
          ),
        ];
  const actions = actionsRendered.items;
  const actionSection =
    actions.length === 0
      ? []
      : [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "Action items" }],
          },
          ...Array.map(actions, paragraph),
        ];
  const contextDetailsContent = [...context, ...alternativeContent];
  const contextSection =
    contextDetailsContent.length === 0
      ? []
      : [details({ title: "Context", content: contextDetailsContent })];

  return {
    type: "doc",
    content: [paragraph(summaryContent), ...actionSection, ...contextSection],
  };
});
