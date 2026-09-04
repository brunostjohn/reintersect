import type { PreparedDecisionComposition } from "#composition/types";
import type { PreparedDecisionConversation } from "#conversation/types";
import type { PreparedDecisionRender } from "./types";
import { Context } from "effect";
import { ambiguousMemberNames } from "./members";
import { createProductionProvenanceResolver } from "./provenance";
import { createNativeObjectReferenceResolver } from "./references";

export class DecisionRenderContext extends Context.Tag(
  "@reintersect/decisions/DecisionRenderContext",
)<DecisionRenderContext, PreparedDecisionRender>() {}

interface CreateProductionDecisionRenderContextOptions {
  readonly composition: PreparedDecisionComposition;
  readonly conversation: PreparedDecisionConversation;
  readonly referenceRenderer?: PreparedDecisionRender["referenceRenderer"];
}

export const createProductionDecisionRenderContext = ({
  composition,
  conversation,
  referenceRenderer = createNativeObjectReferenceResolver(),
}: CreateProductionDecisionRenderContextOptions) => ({
  ambiguousMemberNames: ambiguousMemberNames(composition.graph.members.values()),
  extraction: composition.extraction,
  graph: composition.graph,
  provenance: createProductionProvenanceResolver({ conversation, graph: composition.graph }),
  referenceObjects: composition.references,
  referenceRenderer,
});
