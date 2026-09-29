import type { HandleRegistry } from "@reintersect/effect/utils/handleRegistry";
import type { IndexedMessage, PreparedDecisionConversation } from "#conversation/index";
import type {
  DecisionObjectReference,
  DecisionResourcePart,
  DecisionResourceReference,
} from "#conversation/schemas";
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

export interface MessageSourceReference {
  readonly messageId: string;
  readonly quote: string | null;
}

export interface ResourceSourceReference {
  readonly referenceId: string;
  readonly partId: string;
  readonly quote: string;
}

export type SourceReference = MessageSourceReference | ResourceSourceReference;

export interface ResolvedMessageSource<A extends SourceReference> {
  readonly kind: "message";
  readonly source: A;
  readonly message: IndexedMessage;
  readonly sourceIndex: number;
}

export interface ResolvedResourceSource<A extends SourceReference> {
  readonly kind: "resource";
  readonly source: A;
  readonly reference: DecisionResourceReference;
  readonly part: DecisionResourcePart;
  readonly sourceIndex: number;
}

export type ResolvedSource<A extends SourceReference> =
  | ResolvedMessageSource<A>
  | ResolvedResourceSource<A>;

export type PreparedDecisionExtraction = Readonly<
  PreparedDecisionConversation & ReturnType<typeof buildExtractionConversationProjection>
>;
