import type { PreparedDecisionComposition } from "#composition/types";
import type { PreparedDecisionConversation } from "#conversation/types";
import type { PreparedDecisionRender } from "./types";
import { Context } from "effect";
import { ambiguousMemberNames } from "./members";
import { createProductionProvenanceResolver } from "./provenance";

export class DecisionRenderContext extends Context.Tag(
  "@reintersect/decisions/DecisionRenderContext",
)<DecisionRenderContext, PreparedDecisionRender>() {}

interface CreateProductionDecisionRenderContextOptions {
  readonly composition: PreparedDecisionComposition;
  readonly conversation: PreparedDecisionConversation;
}

const renderContext = (
  composition: PreparedDecisionComposition,
  provenance: PreparedDecisionRender["provenance"],
): PreparedDecisionRender => ({
  ambiguousMemberNames: ambiguousMemberNames(composition.graph.members.values()),
  extraction: composition.extraction,
  graph: composition.graph,
  provenance,
});

export const createProductionDecisionRenderContext = ({
  composition,
  conversation,
}: CreateProductionDecisionRenderContextOptions) =>
  renderContext(
    composition,
    createProductionProvenanceResolver({ conversation, graph: composition.graph }),
  );
