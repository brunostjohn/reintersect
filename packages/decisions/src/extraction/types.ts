import type { PreparedDecisionConversation } from "#conversation/index";
import type { HandleRegistry } from "#transport/types";
import type { buildExtractionConversationProjection } from "./promptProjection";

export interface ExtractionMemberResolution {
  readonly kind: "member";
  readonly memberId: string;
}

export type ExtractionHandleRegistry = HandleRegistry<"member", ExtractionMemberResolution>;

export type PreparedDecisionExtraction = Readonly<
  PreparedDecisionConversation & ReturnType<typeof buildExtractionConversationProjection>
>;
