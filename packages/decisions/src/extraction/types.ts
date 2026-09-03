import type { IndexedMessage, PreparedDecisionConversation } from "#conversation/index";
import type { HandleRegistry } from "#transport/types";
import type { buildExtractionConversationProjection } from "./promptProjection";

export interface ExtractionMemberResolution {
  readonly kind: "member";
  readonly memberId: string;
}

export type ExtractionHandleRegistry = HandleRegistry<"member", ExtractionMemberResolution>;

export interface SourceReference {
  readonly messageId: string;
  readonly quote: string | null;
}

export interface ResolvedSource<A extends SourceReference> {
  readonly source: A;
  readonly message: IndexedMessage;
  readonly sourceIndex: number;
}

export type PreparedDecisionExtraction = Readonly<
  PreparedDecisionConversation & ReturnType<typeof buildExtractionConversationProjection>
>;
