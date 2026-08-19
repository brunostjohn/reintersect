import type { JSONContent } from "@tiptap/core";
import type {
  DecidedDecisionExtraction,
  DecisionComposition,
  DecisionConversation,
} from "#schemas";
import type { DecisionReferenceError } from "#shared/referenceValidation";
import type { DecisionExtractionShapeError } from "#shared/validationError";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { normalizeDecisionComposition } from "#composition/validation";
import { actionItemContent, alternativeContent, details, paragraph } from "./nodes";
import { extractionSourceMap, type MessageKinds } from "./provenance";
import {
  ambiguousFirstNames,
  memberMap,
  normalizeSegmentSpacing,
  renderSegments,
} from "./segments";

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
  const context = Array.flatMap(contextRendered.sections, (section) => [
    {
      type: "heading",
      attrs: { level: 3 },
      content: [{ type: "text", text: section.title }],
    },
    paragraph(section.content),
  ]);
  const actions =
    actionsRendered.items.length === 0
      ? []
      : [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "Action items" }],
          },
          ...Array.map(actionsRendered.items, paragraph),
        ];
  const contextDetails = [...context, ...alternativeContent(extraction, messageKinds)];

  return {
    type: "doc",
    content: [
      paragraph(summary.content),
      ...actions,
      ...(contextDetails.length === 0
        ? []
        : [details({ title: "Context", content: contextDetails })]),
    ],
  };
});
