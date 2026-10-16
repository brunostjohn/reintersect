import { Schema } from "effect";
import {
  ReintersectApiCircleMentionUnavailableError,
  ReintersectApiInvalidAssetReferenceError,
  ReintersectApiInvalidDocumentError,
  ReintersectApiInvalidEmojiNameError,
  ReintersectApiMentionUnavailableError,
  ReintersectApiUnsafeLinkError,
} from "#errors/document";
import {
  ReintersectApiInvalidCursorError,
  ReintersectApiInvalidRequestError,
  ReintersectApiRateLimitExceededError,
} from "#errors/request";
import {
  ReintersectApiConversationNotFoundError,
  ReintersectApiReplyNestingLimitError,
  ReintersectApiReplyNotFoundError,
} from "#errors/resource";
import {
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
} from "#errors/service";
import { ReintersectApiRepliesCreateError } from "#errors/types";
import {
  ReintersectAppBlockFinalError,
  ReintersectAppBlockNotFoundError,
  ReintersectAppBlockPropsInvalidError,
  ReintersectAppBlockStateInvalidError,
  ReintersectAppBlockTypeUnknownError,
  ReintersectAppBlockVersionConflictError,
  ReintersectAppInteractionExpiredError,
  ReintersectAppInteractionPendingError,
  ReintersectAppInvocationBlockMismatchError,
  ReintersectAppInvocationClosedError,
  ReintersectAppInvocationUpdateRateLimitedError,
  ReintersectAppInvocationVisibilityMismatchError,
  ReintersectAppMemberNotFoundError,
  ReintersectAppReferenceKindUnknownError,
  ReintersectAppResponseInvalidError,
  ReintersectAppScopeMissingError,
} from "./errors";
import { ReintersectAppCircleNotFoundError } from "./knowledgeErrors";

const base = Schema.Union(
  ReintersectApiInvalidRequestError,
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
);

const blockWrite = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppBlockNotFoundError,
  ReintersectAppBlockStateInvalidError,
  ReintersectAppBlockVersionConflictError,
  ReintersectAppBlockFinalError,
  ReintersectAppResponseInvalidError,
);

export const ReintersectAppBlocksInsertError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppBlockTypeUnknownError,
  ReintersectAppBlockPropsInvalidError,
  ReintersectAppResponseInvalidError,
  ReintersectApiConversationNotFoundError,
  ReintersectApiReplyNotFoundError,
  ReintersectApiReplyNestingLimitError,
  ReintersectAppCircleNotFoundError,
);
export const ReintersectAppBlocksGetError = Schema.Union(base, ReintersectAppBlockNotFoundError);
export const ReintersectAppBlocksUpdateError = blockWrite;
export const ReintersectAppBlocksReplaceStateError = blockWrite;
export const ReintersectAppBlocksRevalidateError = Schema.Union(
  base,
  ReintersectAppBlockNotFoundError,
  ReintersectAppBlockFinalError,
  ReintersectAppBlockStateInvalidError,
  ReintersectAppBlockVersionConflictError,
  ReintersectAppResponseInvalidError,
);
export const ReintersectAppRepliesCreateError = Schema.Union(
  ReintersectApiRepliesCreateError,
  ReintersectAppCircleNotFoundError,
  ReintersectAppScopeMissingError,
);
export const ReintersectAppInvocationsRespondError = Schema.Union(
  base,
  ReintersectApiInvalidDocumentError,
  ReintersectApiMentionUnavailableError,
  ReintersectApiCircleMentionUnavailableError,
  ReintersectApiInvalidEmojiNameError,
  ReintersectApiUnsafeLinkError,
  ReintersectApiInvalidAssetReferenceError,
  ReintersectAppInteractionExpiredError,
  ReintersectAppBlockTypeUnknownError,
  ReintersectAppBlockPropsInvalidError,
  ReintersectAppResponseInvalidError,
);
export const ReintersectAppInvocationsUpdateError = Schema.Union(
  ReintersectAppInvocationsRespondError,
  ReintersectAppInteractionPendingError,
  ReintersectAppInvocationClosedError,
  ReintersectAppInvocationUpdateRateLimitedError,
  ReintersectAppInvocationVisibilityMismatchError,
  ReintersectAppInvocationBlockMismatchError,
  ReintersectAppBlockFinalError,
  ReintersectAppBlockVersionConflictError,
);
export const ReintersectAppBlocksQueryError = Schema.Union(
  base,
  ReintersectApiInvalidCursorError,
  ReintersectAppBlockTypeUnknownError,
);
export const ReintersectAppBlocksUpdateWhereError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppBlockTypeUnknownError,
  ReintersectAppBlockStateInvalidError,
);
export const ReintersectAppReferencesRevalidateError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppReferenceKindUnknownError,
);
export const ReintersectAppReferencesPushError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppReferenceKindUnknownError,
);
export const ReintersectAppNotificationsSendError = Schema.Union(
  base,
  ReintersectAppScopeMissingError,
  ReintersectAppMemberNotFoundError,
  ReintersectApiRateLimitExceededError,
);
