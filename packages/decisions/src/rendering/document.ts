import type { JSONContent } from "@tiptap/core";
import type { ValidatedDecisionComposition } from "#composition/types";
import type {
  DecidedDecisionExtraction,
  DecisionComposition,
  DecisionConversation,
} from "#schemas";
import { headingNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashSet } from "effect";
import { DecisionCompositionContext, prepareDecisionComposition } from "#composition/context";
import { decodeDecisionComposition } from "#composition/validation";
import { prepareDecisionConversation } from "#conversation/index";
import { createProductionDecisionRenderContext, DecisionRenderContext } from "./context";
import { decisionDocumentNode } from "./layout";
import { actionItemContent, alternativeContent } from "./nodes";
import { normalizeSegmentSpacing, renderSegments } from "./segments";

interface RenderValidatedDecisionDocumentOptions {
  readonly composition: ValidatedDecisionComposition;
}

export const renderValidatedDecisionDocument = Effect.fn("decision.render.validated")(function* ({
  composition,
}: RenderValidatedDecisionDocumentOptions) {
  const render = yield* DecisionRenderContext;

  const summarySegments = normalizeSegmentSpacing(composition.summary);
  const contextSections = Array.map(composition.context, (section, index) => ({
    ...section,
    content: normalizeSegmentSpacing(section.content),
    index,
  }));
  const summary = yield* renderSegments({
    attachProvenance: false,
    context: render,
    path: ["summary"],
    seenMembers: HashSet.empty(),
    segments: summarySegments,
  });
  const actionsRendered = yield* Effect.reduce(
    Array.map(render.extraction.actionItems, (item, index) => ({ index, item })),
    { items: Array.empty<readonly JSONContent[]>(), seenMembers: summary.seenMembers },
    (accumulator, { index, item }) =>
      actionItemContent({
        context: render,
        index,
        item,
        seenMembers: accumulator.seenMembers,
      }).pipe(
        Effect.map((rendered) => ({
          items: [...accumulator.items, rendered.content],
          seenMembers: rendered.seenMembers,
        })),
      ),
  );
  const contextRendered = yield* Effect.reduce(
    contextSections,
    {
      sections: Array.empty<{ title: string; content: readonly JSONContent[] }>(),
      seenMembers: actionsRendered.seenMembers,
    },
    (accumulator, section) =>
      renderSegments({
        attachProvenance: true,
        context: render,
        path: ["context", section.index, "content"],
        seenMembers: accumulator.seenMembers,
        segments: section.content,
      }).pipe(
        Effect.map((rendered) => ({
          sections: [...accumulator.sections, { title: section.title, content: rendered.content }],
          seenMembers: rendered.seenMembers,
        })),
      ),
  );
  const alternatives = yield* alternativeContent(render);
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
  const contextDetails = [...context, ...alternatives];

  return decisionDocumentNode({
    summary: summary.content,
    actionItems: actions,
    context: contextDetails,
  });
});

interface RenderDecisionDocumentOptions {
  readonly extraction: DecidedDecisionExtraction;
  readonly composition: DecisionComposition;
  readonly conversation: DecisionConversation;
}

export const renderDecisionDocument = Effect.fn("decision.render")(function* ({
  extraction,
  composition,
  conversation,
}: RenderDecisionDocumentOptions) {
  const preparedConversation = yield* prepareDecisionConversation(conversation);
  const preparedComposition = prepareDecisionComposition(extraction, preparedConversation);
  const validated = yield* decodeDecisionComposition({
    title: composition.title,
    summary: composition.summary,
    context: composition.context,
  }).pipe(Effect.provideService(DecisionCompositionContext, preparedComposition));
  const render = createProductionDecisionRenderContext({
    composition: preparedComposition,
    conversation: preparedConversation,
  });

  return yield* renderValidatedDecisionDocument({ composition: validated }).pipe(
    Effect.provideService(DecisionRenderContext, render),
  );
});
