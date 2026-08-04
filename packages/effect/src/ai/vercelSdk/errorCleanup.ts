import {
  AISDKError,
  APICallError,
  DownloadError,
  EmptyResponseBodyError,
  InvalidArgumentError,
  InvalidDataContentError,
  InvalidMessageRoleError,
  InvalidPromptError,
  InvalidResponseDataError,
  InvalidToolApprovalError,
  InvalidToolInputError,
  JSONParseError,
  LoadAPIKeyError,
  LoadSettingError,
  MessageConversionError,
  NoContentGeneratedError,
  NoImageGeneratedError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  NoSpeechGeneratedError,
  NoSuchModelError,
  NoSuchProviderError,
  NoSuchProviderReferenceError,
  NoSuchToolError,
  NoTranscriptGeneratedError,
  NoVideoGeneratedError,
  RetryError,
  ToolCallNotFoundForApprovalError,
  ToolCallRepairError,
  TooManyEmbeddingValuesForCallError,
  TypeValidationError,
  UIMessageStreamError,
  UnsupportedFunctionalityError,
} from "ai";
import { Match, Option } from "effect";
import {
  AIAPICallErrorCause,
  AIDownloadErrorCause,
  AIEmptyResponseBodyErrorCause,
  AIInvalidArgumentErrorCause,
  AIInvalidDataContentErrorCause,
  AIInvalidMessageRoleErrorCause,
  AIInvalidPromptErrorCause,
  AIInvalidResponseDataErrorCause,
  AIInvalidToolApprovalErrorCause,
  AIInvalidToolInputErrorCause,
  AIJSONParseErrorCause,
  AILoadAPIKeyErrorCause,
  AILoadSettingErrorCause,
  AIMessageConversionErrorCause,
  AINoContentGeneratedErrorCause,
  AINoImageGeneratedErrorCause,
  AINoObjectGeneratedErrorCause,
  AINoOutputGeneratedErrorCause,
  AINoSpeechGeneratedErrorCause,
  AINoSuchModelErrorCause,
  AINoSuchProviderErrorCause,
  AINoSuchProviderReferenceErrorCause,
  AINoSuchToolErrorCause,
  AINoTranscriptGeneratedErrorCause,
  AINoVideoGeneratedErrorCause,
  AIRetryErrorCause,
  AIToolCallNotFoundForApprovalErrorCause,
  AIToolCallRepairErrorCause,
  AITooManyEmbeddingValuesForCallErrorCause,
  AITypeValidationErrorCause,
  AIUIMessageStreamErrorCause,
  AIUnsupportedFunctionalityErrorCause,
  type AiGenerationCause,
} from "#errors/index";

export const checkForAIErrorAndReturnTheRightCause = (
  error: unknown,
  fallback: AiGenerationCause,
) => {
  if (!(error instanceof AISDKError)) {
    return fallback;
  }

  return Match.value(error)
    .pipe(
      Match.when(
        Match.instanceOf(APICallError),
        () =>
          new AIAPICallErrorCause({
            message: "API call error",
            originalError: Option.some(error as APICallError),
          }),
      ),
      Match.when(
        Match.instanceOf(DownloadError),
        () =>
          new AIDownloadErrorCause({
            message: "Download error",
            originalError: Option.some(error as DownloadError),
          }),
      ),
      Match.when(
        Match.instanceOf(EmptyResponseBodyError),
        () =>
          new AIEmptyResponseBodyErrorCause({
            message: "Empty response body error",
            originalError: Option.some(error as EmptyResponseBodyError),
          }),
      ),
      Match.when(
        Match.instanceOf(InvalidArgumentError),
        () =>
          new AIInvalidArgumentErrorCause({
            message: "Invalid argument error",
            originalError: Option.some(error as InvalidArgumentError),
          }),
      ),
      Match.when(
        Match.instanceOf(InvalidDataContentError),
        () =>
          new AIInvalidDataContentErrorCause({
            message: "Invalid data content error",
            originalError: Option.some(error as InvalidDataContentError),
          }),
      ),
      Match.when(
        Match.instanceOf(InvalidMessageRoleError),
        () =>
          new AIInvalidMessageRoleErrorCause({
            message: "Invalid message role error",
            originalError: Option.some(error as InvalidMessageRoleError),
          }),
      ),
      Match.when(
        Match.instanceOf(InvalidPromptError),
        () =>
          new AIInvalidPromptErrorCause({
            message: "Invalid prompt error",
            originalError: Option.some(error as InvalidPromptError),
          }),
      ),
      Match.when(
        Match.instanceOf(InvalidResponseDataError),
        () =>
          new AIInvalidResponseDataErrorCause({
            message: "Invalid response data error",
            originalError: Option.some(error as InvalidResponseDataError),
          }),
      ),
      Match.when(
        Match.instanceOf(InvalidToolApprovalError),
        () =>
          new AIInvalidToolApprovalErrorCause({
            message: "Invalid tool approval error",
            originalError: Option.some(error as InvalidToolApprovalError),
          }),
      ),
      Match.when(
        Match.instanceOf(JSONParseError),
        () =>
          new AIJSONParseErrorCause({
            message: "JSON parse error",
            originalError: Option.some(error as JSONParseError),
          }),
      ),
      Match.when(
        Match.instanceOf(LoadAPIKeyError),
        () =>
          new AILoadAPIKeyErrorCause({
            message: "Load API key error",
            originalError: Option.some(error as LoadAPIKeyError),
          }),
      ),
      Match.when(
        Match.instanceOf(LoadSettingError),
        () =>
          new AILoadSettingErrorCause({
            message: "Load setting error",
            originalError: Option.some(error as LoadSettingError),
          }),
      ),
      Match.when(
        Match.instanceOf(MessageConversionError),
        () =>
          new AIMessageConversionErrorCause({
            message: "Message conversion error",
            originalError: Option.some(error as MessageConversionError),
          }),
      ),
      Match.when(
        Match.instanceOf(NoSpeechGeneratedError),
        () =>
          new AINoSpeechGeneratedErrorCause({
            message: "No speech generated error",
            originalError: Option.some(error as NoSpeechGeneratedError),
          }),
      ),
      Match.when(
        Match.instanceOf(NoContentGeneratedError),
        () =>
          new AINoContentGeneratedErrorCause({
            message: "No content generated error",
            originalError: Option.some(error as NoContentGeneratedError),
          }),
      ),
      Match.when(
        Match.instanceOf(NoImageGeneratedError),
        () =>
          new AINoImageGeneratedErrorCause({
            message: "No image generated error",
            originalError: Option.some(error as NoImageGeneratedError),
          }),
      ),
      Match.when(
        Match.instanceOf(NoTranscriptGeneratedError),
        () =>
          new AINoTranscriptGeneratedErrorCause({
            message: "No transcript generated error",
            originalError: Option.some(error as NoTranscriptGeneratedError),
          }),
      ),
      Match.when(
        Match.instanceOf(NoVideoGeneratedError),
        () =>
          new AINoVideoGeneratedErrorCause({
            message: "No video generated error",
            originalError: Option.some(error as NoVideoGeneratedError),
          }),
      ),
      Match.when(
        Match.instanceOf(NoObjectGeneratedError),
        () =>
          new AINoObjectGeneratedErrorCause({
            message: "No object generated error",
            originalError: Option.some(error as NoObjectGeneratedError),
          }),
      ),
    )
    .pipe(
      Match.when(
        Match.instanceOf(NoOutputGeneratedError),
        () =>
          new AINoOutputGeneratedErrorCause({
            message: "No output generated error",
            originalError: Option.some(error as NoOutputGeneratedError),
          }),
      ),
      Match.when(
        Match.instanceOf(NoSuchModelError),
        () =>
          new AINoSuchModelErrorCause({
            message: "No such model error",
            originalError: Option.some(error as NoSuchModelError),
          }),
      ),
      Match.when(
        Match.instanceOf(NoSuchProviderError),
        () =>
          new AINoSuchProviderErrorCause({
            message: "No such provider error",
            originalError: Option.some(error as NoSuchProviderError),
          }),
      ),
      Match.when(
        Match.instanceOf(NoSuchProviderReferenceError),
        () =>
          new AINoSuchProviderReferenceErrorCause({
            message: "No such provider reference error",
            originalError: Option.some(error as NoSuchProviderReferenceError),
          }),
      ),
      Match.when(
        Match.instanceOf(NoSuchToolError),
        () =>
          new AINoSuchToolErrorCause({
            message: "No such tool error",
            originalError: Option.some(error as NoSuchToolError),
          }),
      ),
      Match.when(
        Match.instanceOf(RetryError),
        () =>
          new AIRetryErrorCause({
            message: "Retry error",
            originalError: Option.some(error as RetryError),
          }),
      ),
      Match.when(
        Match.instanceOf(ToolCallNotFoundForApprovalError),
        () =>
          new AIToolCallNotFoundForApprovalErrorCause({
            message: "Tool call not found for approval error",
            originalError: Option.some(error as ToolCallNotFoundForApprovalError),
          }),
      ),
      Match.when(
        Match.instanceOf(ToolCallRepairError),
        () =>
          new AIToolCallRepairErrorCause({
            message: "Tool call repair error",
            originalError: Option.some(error as ToolCallRepairError),
          }),
      ),
      Match.when(
        Match.instanceOf(TooManyEmbeddingValuesForCallError),
        () =>
          new AITooManyEmbeddingValuesForCallErrorCause({
            message: "Too many embedding values for call error",
            originalError: Option.some(error as TooManyEmbeddingValuesForCallError),
          }),
      ),
      Match.when(
        Match.instanceOf(TypeValidationError),
        () =>
          new AITypeValidationErrorCause({
            message: "Type validation error",
            originalError: Option.some(error as TypeValidationError),
          }),
      ),
      Match.when(
        Match.instanceOf(UIMessageStreamError),
        () =>
          new AIUIMessageStreamErrorCause({
            message: "UI message stream error",
            originalError: Option.some(error as UIMessageStreamError),
          }),
      ),
      Match.when(
        Match.instanceOf(UnsupportedFunctionalityError),
        () =>
          new AIUnsupportedFunctionalityErrorCause({
            message: "Unsupported functionality error",
            originalError: Option.some(error as UnsupportedFunctionalityError),
          }),
      ),
      Match.when(
        Match.instanceOf(InvalidToolInputError),
        () =>
          new AIInvalidToolInputErrorCause({
            message: "Invalid tool input error",
            originalError: Option.some(error as InvalidToolInputError),
          }),
      ),
      Match.orElse(() => fallback),
    );
};
