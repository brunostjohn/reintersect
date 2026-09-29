import type { HandleRegistry } from "@reintersect/effect/utils/handleRegistry";
import type { IndexedMessage, PreparedDecisionConversation } from "#conversation/index";
import type { DecisionObjectReference } from "#conversation/schemas";
import type { buildExtractionConversationProjection } from "./promptProjection";
import { Schema } from "effect";
import { DecisionObjectReferenceKindSchema } from "#conversation/schemas";

export interface ExtractionMemberResolution {
  readonly kind: "member";
  readonly memberId: string;
}

export interface ExtractionReferenceResolution {
  readonly kind: "reference";
  readonly reference: DecisionObjectReference;
}

export type ExtractionHandleKind = "member" | "reference";
export type ExtractionHandleResolution = ExtractionMemberResolution | ExtractionReferenceResolution;

export type ExtractionHandleRegistry = HandleRegistry<
  ExtractionHandleKind,
  ExtractionHandleResolution
>;

export class ExtractionMemberNotRegisteredError extends Schema.TaggedError<ExtractionMemberNotRegisteredError>()(
  "ExtractionMemberNotRegisteredError",
  { memberId: Schema.String },
) {}

export class ExtractionReferenceNotRegisteredError extends Schema.TaggedError<ExtractionReferenceNotRegisteredError>()(
  "ExtractionReferenceNotRegisteredError",
  {
    kind: DecisionObjectReferenceKindSchema,
    referenceId: Schema.String,
  },
) {}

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
