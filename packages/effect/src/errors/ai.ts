import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class AiGenerateTextCause extends Schema.TaggedError<AiGenerateTextCause>(
  "AiGenerateTextCause",
)("AiGenerateTextCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AiMessageStreamOpaqueCause extends Schema.TaggedError<AiMessageStreamOpaqueCause>(
  "AiMessageStreamOpaqueCause",
)("AiMessageStreamOpaqueCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamTextErrorCause extends Schema.TaggedError<AIStreamTextErrorCause>(
  "AIStreamTextErrorCause",
)("AIStreamTextErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIGetContentErrorCause extends Schema.TaggedError<AIGetContentErrorCause>(
  "AIGetContentErrorCause",
)("AIGetContentErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamReasoningErrorCause extends Schema.TaggedError<AIStreamReasoningErrorCause>(
  "AIStreamReasoningErrorCause",
)("AIStreamReasoningErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamReasoningTextErrorCause extends Schema.TaggedError<AIStreamReasoningTextErrorCause>(
  "AIStreamReasoningTextErrorCause",
)("AIStreamReasoningTextErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamFilesErrorCause extends Schema.TaggedError<AIStreamFilesErrorCause>(
  "AIStreamFilesErrorCause",
)("AIStreamFilesErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamSourcesErrorCause extends Schema.TaggedError<AIStreamSourcesErrorCause>(
  "AIStreamSourcesErrorCause",
)("AIStreamSourcesErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamToolCallsErrorCause extends Schema.TaggedError<AIStreamToolCallsErrorCause>(
  "AIStreamToolCallsErrorCause",
)("AIStreamToolCallsErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamStaticToolCallsErrorCause extends Schema.TaggedError<AIStreamStaticToolCallsErrorCause>(
  "AIStreamStaticToolCallsErrorCause",
)("AIStreamStaticToolCallsErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamDynamicToolCallsErrorCause extends Schema.TaggedError<AIStreamDynamicToolCallsErrorCause>(
  "AIStreamDynamicToolCallsErrorCause",
)("AIStreamDynamicToolCallsErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamStaticToolResultsErrorCause extends Schema.TaggedError<AIStreamStaticToolResultsErrorCause>(
  "AIStreamStaticToolResultsErrorCause",
)("AIStreamStaticToolResultsErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamDynamicToolResultsErrorCause extends Schema.TaggedError<AIStreamDynamicToolResultsErrorCause>(
  "AIStreamDynamicToolResultsErrorCause",
)("AIStreamDynamicToolResultsErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamToolResultsErrorCause extends Schema.TaggedError<AIStreamToolResultsErrorCause>(
  "AIStreamToolResultsErrorCause",
)("AIStreamToolResultsErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamFinishReasonErrorCause extends Schema.TaggedError<AIStreamFinishReasonErrorCause>(
  "AIStreamFinishReasonErrorCause",
)("AIStreamFinishReasonErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamRawFinishReasonErrorCause extends Schema.TaggedError<AIStreamRawFinishReasonErrorCause>(
  "AIStreamRawFinishReasonErrorCause",
)("AIStreamRawFinishReasonErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamUsageErrorCause extends Schema.TaggedError<AIStreamUsageErrorCause>(
  "AIStreamUsageErrorCause",
)("AIStreamUsageErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamTotalUsageErrorCause extends Schema.TaggedError<AIStreamTotalUsageErrorCause>(
  "AIStreamTotalUsageErrorCause",
)("AIStreamTotalUsageErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamWarningsErrorCause extends Schema.TaggedError<AIStreamWarningsErrorCause>(
  "AIStreamWarningsErrorCause",
)("AIStreamWarningsErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamStepsErrorCause extends Schema.TaggedError<AIStreamStepsErrorCause>(
  "AIStreamStepsErrorCause",
)("AIStreamStepsErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamFinalStepErrorCause extends Schema.TaggedError<AIStreamFinalStepErrorCause>(
  "AIStreamFinalStepErrorCause",
)("AIStreamFinalStepErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamRequestErrorCause extends Schema.TaggedError<AIStreamRequestErrorCause>(
  "AIStreamRequestErrorCause",
)("AIStreamRequestErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamResponseErrorCause extends Schema.TaggedError<AIStreamResponseErrorCause>(
  "AIStreamResponseErrorCause",
)("AIStreamResponseErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamResponseMessagesErrorCause extends Schema.TaggedError<AIStreamResponseMessagesErrorCause>(
  "AIStreamResponseMessagesErrorCause",
)("AIStreamResponseMessagesErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamProviderMetadataErrorCause extends Schema.TaggedError<AIStreamProviderMetadataErrorCause>(
  "AIStreamProviderMetadataErrorCause",
)("AIStreamProviderMetadataErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIStreamOutputErrorCause extends Schema.TaggedError<AIStreamOutputErrorCause>(
  "AIStreamOutputErrorCause",
)("AIStreamOutputErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIAPICallErrorCause extends Schema.TaggedError<AIAPICallErrorCause>(
  "AIAPICallErrorCause",
)("AIAPICallErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIDownloadErrorCause extends Schema.TaggedError<AIDownloadErrorCause>(
  "AIDownloadErrorCause",
)("AIDownloadErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIEmptyResponseBodyErrorCause extends Schema.TaggedError<AIEmptyResponseBodyErrorCause>(
  "AIEmptyResponseBodyErrorCause",
)("AIEmptyResponseBodyErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIInvalidArgumentErrorCause extends Schema.TaggedError<AIInvalidArgumentErrorCause>(
  "AIInvalidArgumentErrorCause",
)("AIInvalidArgumentErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIInvalidDataContentErrorCause extends Schema.TaggedError<AIInvalidDataContentErrorCause>(
  "AIInvalidDataContentErrorCause",
)("AIInvalidDataContentErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIInvalidMessageRoleErrorCause extends Schema.TaggedError<AIInvalidMessageRoleErrorCause>(
  "AIInvalidMessageRoleErrorCause",
)("AIInvalidMessageRoleErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIInvalidPromptErrorCause extends Schema.TaggedError<AIInvalidPromptErrorCause>(
  "AIInvalidPromptErrorCause",
)("AIInvalidPromptErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIInvalidResponseDataErrorCause extends Schema.TaggedError<AIInvalidResponseDataErrorCause>(
  "AIInvalidResponseDataErrorCause",
)("AIInvalidResponseDataErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIInvalidToolApprovalErrorCause extends Schema.TaggedError<AIInvalidToolApprovalErrorCause>(
  "AIInvalidToolApprovalErrorCause",
)("AIInvalidToolApprovalErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIJSONParseErrorCause extends Schema.TaggedError<AIJSONParseErrorCause>(
  "AIJSONParseErrorCause",
)("AIJSONParseErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AILoadSettingErrorCause extends Schema.TaggedError<AILoadSettingErrorCause>(
  "AILoadSettingErrorCause",
)("AILoadSettingErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIMessageConversionErrorCause extends Schema.TaggedError<AIMessageConversionErrorCause>(
  "AIMessageConversionErrorCause",
)("AIMessageConversionErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AINoSpeechGeneratedErrorCause extends Schema.TaggedError<AINoSpeechGeneratedErrorCause>(
  "AINoSpeechGeneratedErrorCause",
)("AINoSpeechGeneratedErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AINoContentGeneratedErrorCause extends Schema.TaggedError<AINoContentGeneratedErrorCause>(
  "AINoContentGeneratedErrorCause",
)("AINoContentGeneratedErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AINoImageGeneratedErrorCause extends Schema.TaggedError<AINoImageGeneratedErrorCause>(
  "AINoImageGeneratedErrorCause",
)("AINoImageGeneratedErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AINoTranscriptGeneratedErrorCause extends Schema.TaggedError<AINoTranscriptGeneratedErrorCause>(
  "AINoTranscriptGeneratedErrorCause",
)("AINoTranscriptGeneratedErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AINoVideoGeneratedErrorCause extends Schema.TaggedError<AINoVideoGeneratedErrorCause>(
  "AINoVideoGeneratedErrorCause",
)("AINoVideoGeneratedErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AINoObjectGeneratedErrorCause extends Schema.TaggedError<AINoObjectGeneratedErrorCause>(
  "AINoObjectGeneratedErrorCause",
)("AINoObjectGeneratedErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AINoOutputGeneratedErrorCause extends Schema.TaggedError<AINoOutputGeneratedErrorCause>(
  "AINoOutputGeneratedErrorCause",
)("AINoOutputGeneratedErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AINoSuchModelErrorCause extends Schema.TaggedError<AINoSuchModelErrorCause>(
  "AINoSuchModelErrorCause",
)("AINoSuchModelErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AINoSuchProviderErrorCause extends Schema.TaggedError<AINoSuchProviderErrorCause>(
  "AINoSuchProviderErrorCause",
)("AINoSuchProviderErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AINoSuchProviderReferenceErrorCause extends Schema.TaggedError<AINoSuchProviderReferenceErrorCause>(
  "AINoSuchProviderReferenceErrorCause",
)("AINoSuchProviderReferenceErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AINoSuchToolErrorCause extends Schema.TaggedError<AINoSuchToolErrorCause>(
  "AINoSuchToolErrorCause",
)("AINoSuchToolErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIRetryErrorCause extends Schema.TaggedError<AIRetryErrorCause>("AIRetryErrorCause")(
  "AIRetryErrorCause",
  {
    originalError: Schema.Option(Schema.Unknown),
    message: Schema.String,
  },
) {}

export class AITooManyEmbeddingValuesForCallErrorCause extends Schema.TaggedError<AITooManyEmbeddingValuesForCallErrorCause>(
  "AITooManyEmbeddingValuesForCallErrorCause",
)("AITooManyEmbeddingValuesForCallErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AITypeValidationErrorCause extends Schema.TaggedError<AITypeValidationErrorCause>(
  "AITypeValidationErrorCause",
)("AITypeValidationErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIUIMessageStreamErrorCause extends Schema.TaggedError<AIUIMessageStreamErrorCause>(
  "AIUIMessageStreamErrorCause",
)("AIUIMessageStreamErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIUnsupportedFunctionalityErrorCause extends Schema.TaggedError<AIUnsupportedFunctionalityErrorCause>(
  "AIUnsupportedFunctionalityErrorCause",
)("AIUnsupportedFunctionalityErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIToolCallNotFoundForApprovalErrorCause extends Schema.TaggedError<AIToolCallNotFoundForApprovalErrorCause>(
  "AIToolCallNotFoundForApprovalErrorCause",
)("AIToolCallNotFoundForApprovalErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIToolCallRepairErrorCause extends Schema.TaggedError<AIToolCallRepairErrorCause>(
  "AIToolCallRepairErrorCause",
)("AIToolCallRepairErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AILoadAPIKeyErrorCause extends Schema.TaggedError<AILoadAPIKeyErrorCause>(
  "AILoadAPIKeyErrorCause",
)("AILoadAPIKeyErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIInvalidToolInputErrorCause extends Schema.TaggedError<AIInvalidToolInputErrorCause>(
  "AIInvalidToolInputErrorCause",
)("AIInvalidToolInputErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentCreateSessionErrorCause extends Schema.TaggedError<AIHarnessAgentCreateSessionErrorCause>(
  "AIHarnessAgentCreateSessionErrorCause",
)("AIHarnessAgentCreateSessionErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentGenerateErrorCause extends Schema.TaggedError<AIHarnessAgentGenerateErrorCause>(
  "AIHarnessAgentGenerateErrorCause",
)("AIHarnessAgentGenerateErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentStreamErrorCause extends Schema.TaggedError<AIHarnessAgentStreamErrorCause>(
  "AIHarnessAgentStreamErrorCause",
)("AIHarnessAgentStreamErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentContinueGenerateErrorCause extends Schema.TaggedError<AIHarnessAgentContinueGenerateErrorCause>(
  "AIHarnessAgentContinueGenerateErrorCause",
)("AIHarnessAgentContinueGenerateErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentContinueStreamErrorCause extends Schema.TaggedError<AIHarnessAgentContinueStreamErrorCause>(
  "AIHarnessAgentContinueStreamErrorCause",
)("AIHarnessAgentContinueStreamErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentSessionCompactErrorCause extends Schema.TaggedError<AIHarnessAgentSessionCompactErrorCause>(
  "AIHarnessAgentSessionCompactErrorCause",
)("AIHarnessAgentSessionCompactErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentSessionDetachErrorCause extends Schema.TaggedError<AIHarnessAgentSessionDetachErrorCause>(
  "AIHarnessAgentSessionDetachErrorCause",
)("AIHarnessAgentSessionDetachErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentSessionStopErrorCause extends Schema.TaggedError<AIHarnessAgentSessionStopErrorCause>(
  "AIHarnessAgentSessionStopErrorCause",
)("AIHarnessAgentSessionStopErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentSessionDestroyErrorCause extends Schema.TaggedError<AIHarnessAgentSessionDestroyErrorCause>(
  "AIHarnessAgentSessionDestroyErrorCause",
)("AIHarnessAgentSessionDestroyErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentSessionSuspendTurnErrorCause extends Schema.TaggedError<AIHarnessAgentSessionSuspendTurnErrorCause>(
  "AIHarnessAgentSessionSuspendTurnErrorCause",
)("AIHarnessAgentSessionSuspendTurnErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentSessionPromptTurnErrorCause extends Schema.TaggedError<AIHarnessAgentSessionPromptTurnErrorCause>(
  "AIHarnessAgentSessionPromptTurnErrorCause",
)("AIHarnessAgentSessionPromptTurnErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentSessionContinueTurnErrorCause extends Schema.TaggedError<AIHarnessAgentSessionContinueTurnErrorCause>(
  "AIHarnessAgentSessionContinueTurnErrorCause",
)("AIHarnessAgentSessionContinueTurnErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentSessionPromptTurnWaitDoneErrorCause extends Schema.TaggedError<AIHarnessAgentSessionPromptTurnWaitDoneErrorCause>(
  "AIHarnessAgentSessionPromptTurnWaitDoneErrorCause",
)("AIHarnessAgentSessionPromptTurnWaitDoneErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIHarnessAgentSessionContinueTurnWaitDoneErrorCause extends Schema.TaggedError<AIHarnessAgentSessionContinueTurnWaitDoneErrorCause>(
  "AIHarnessAgentSessionContinueTurnWaitDoneErrorCause",
)("AIHarnessAgentSessionContinueTurnWaitDoneErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export class AIValidationErrorCause extends Schema.TaggedError<AIValidationErrorCause>(
  "AIValidationErrorCause",
)("AIValidationErrorCause", {
  originalError: Schema.Option(Schema.Unknown),
  message: Schema.String,
}) {}

export const AiGenerationCause = Schema.Union(
  AiGenerateTextCause,
  AiMessageStreamOpaqueCause,
  AIStreamTextErrorCause,
  AIGetContentErrorCause,
  AIStreamReasoningErrorCause,
  AIStreamFinishReasonErrorCause,
  AIStreamOutputErrorCause,
  AIStreamReasoningTextErrorCause,
  AIStreamFilesErrorCause,
  AIStreamSourcesErrorCause,
  AIStreamToolCallsErrorCause,
  AIStreamStaticToolCallsErrorCause,
  AIStreamDynamicToolCallsErrorCause,
  AIStreamStaticToolResultsErrorCause,
  AIStreamDynamicToolResultsErrorCause,
  AIStreamToolResultsErrorCause,
  AIStreamUsageErrorCause,
  AIStreamTotalUsageErrorCause,
  AIStreamWarningsErrorCause,
  AIStreamStepsErrorCause,
  AIStreamFinalStepErrorCause,
  AIStreamRequestErrorCause,
  AIStreamResponseErrorCause,
  AIStreamResponseMessagesErrorCause,
  AIStreamProviderMetadataErrorCause,
  AIStreamRawFinishReasonErrorCause,
  AIAPICallErrorCause,
  AIDownloadErrorCause,
  AIEmptyResponseBodyErrorCause,
  AIInvalidArgumentErrorCause,
  AIInvalidDataContentErrorCause,
  AIInvalidMessageRoleErrorCause,
  AIInvalidPromptErrorCause,
  AIInvalidResponseDataErrorCause,
  AIInvalidToolApprovalErrorCause,
  AIJSONParseErrorCause,
  AILoadAPIKeyErrorCause,
  AILoadSettingErrorCause,
  AIMessageConversionErrorCause,
  AINoSpeechGeneratedErrorCause,
  AINoContentGeneratedErrorCause,
  AINoImageGeneratedErrorCause,
  AINoTranscriptGeneratedErrorCause,
  AINoVideoGeneratedErrorCause,
  AINoObjectGeneratedErrorCause,
  AINoOutputGeneratedErrorCause,
  AINoSuchModelErrorCause,
  AINoSuchProviderErrorCause,
  AINoSuchProviderReferenceErrorCause,
  AINoSuchToolErrorCause,
  AIRetryErrorCause,
  AITooManyEmbeddingValuesForCallErrorCause,
  AITypeValidationErrorCause,
  AIUIMessageStreamErrorCause,
  AIUnsupportedFunctionalityErrorCause,
  AIToolCallNotFoundForApprovalErrorCause,
  AIToolCallRepairErrorCause,
  AIInvalidToolInputErrorCause,
  AIHarnessAgentCreateSessionErrorCause,
  AIHarnessAgentGenerateErrorCause,
  AIHarnessAgentStreamErrorCause,
  AIHarnessAgentContinueGenerateErrorCause,
  AIHarnessAgentContinueStreamErrorCause,
  AIHarnessAgentSessionCompactErrorCause,
  AIHarnessAgentSessionDetachErrorCause,
  AIHarnessAgentSessionStopErrorCause,
  AIHarnessAgentSessionDestroyErrorCause,
  AIHarnessAgentSessionSuspendTurnErrorCause,
  AIHarnessAgentSessionPromptTurnErrorCause,
  AIHarnessAgentSessionContinueTurnErrorCause,
  AIHarnessAgentSessionPromptTurnWaitDoneErrorCause,
  AIHarnessAgentSessionContinueTurnWaitDoneErrorCause,
  AIValidationErrorCause,
);
export type AiGenerationCause = Schema.Schema.Type<typeof AiGenerationCause>;

// Named AiGenerationError (not AiError) to avoid colliding with @effect/ai's AiError export.
export class AiGenerationError extends Schema.TaggedError<AiGenerationError>("AiGenerationError")(
  "AiGenerationError",
  {
    cause: AiGenerationCause,
  },
  HttpApiSchema.annotations({ status: 502 }),
) {}
