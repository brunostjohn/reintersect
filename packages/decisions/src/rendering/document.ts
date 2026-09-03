import type { JSONContent } from "@tiptap/core";
import type {
  DecidedDecisionExtraction,
  DecisionComposition,
  DecisionConversation,
} from "#schemas";
import type { DecisionReferenceError } from "#shared/referenceValidation";
import type { DecisionExtractionShapeError } from "#shared/validationError";
import { headingNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { isAlternativeOption } from "#composition/projection";
import { normalizeDecisionComposition } from "#composition/validation";
import { requireDecisionReference } from "#shared/referenceValidation";
import { decisionDocumentNode } from "./layout";
import { actionItemContent, alternativeContent } from "./nodes";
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
  const sources = extractionSourceMap(extraction);

  if (conversation !== undefined) {
    const messageIds = HashSet.fromIterable(
      Array.map(conversation.messages, (message) => message.messageId),
    );
    const dispositionSources = pipe(
      extraction.options,
      Array.filter(isAlternativeOption),
      Array.flatMap((option) => option.dispositionSources),
    );
    const citedSources: ReadonlyArray<{
      readonly messageId: string;
      readonly quote: string | null;
    }> = [
      ...Array.flatMap(Array.fromIterable(HashMap.values(sources)), (value) => value),
      ...dispositionSources,
      ...Array.flatMap(extraction.actionItems, (item) => item.ownershipSources),
    ];

    yield* Effect.forEach(citedSources, (source) =>
      requireDecisionReference({
        isKnown: HashSet.has(messageIds, source.messageId),
        path: ["render", "sources", "messageId"],
      }),
    );
  }

  const summarySegments = normalizeSegmentSpacing(validatedComposition.summary);
  const contextSections = Array.map(validatedComposition.context, (section) => ({
    ...section,
    content: normalizeSegmentSpacing(section.content),
  }));
  const ambiguous = ambiguousFirstNames(extraction.members);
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
    headingNode(3, [textNode(section.title)]),
    paragraphNode(section.content),
  ]);
  const actions =
    actionsRendered.items.length === 0
      ? []
      : [
          headingNode(2, [textNode("Action items")]),
          ...Array.map(actionsRendered.items, paragraphNode),
        ];
  const contextDetails = [...context, ...alternativeContent(extraction, messageKinds)];

  return decisionDocumentNode({
    summary: summary.content,
    actionItems: actions,
    context: contextDetails,
  });
});
