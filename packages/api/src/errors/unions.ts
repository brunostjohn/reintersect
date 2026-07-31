import { Schema } from "effect";
import {
  ReintersectApiEmptyAssetError,
  ReintersectApiInvalidAssetMimeTypeError,
  ReintersectApiInvalidAssetNameError,
  ReintersectApiUploadFailedError,
} from "./asset";
import {
  ReintersectApiKeyExpiredError,
  ReintersectApiKeyInvalidError,
  ReintersectApiKeyMissingError,
} from "./authentication";
import {
  ReintersectApiInsufficientAccessError,
  ReintersectApiMemberInactiveError,
  ReintersectApiSubscriptionRequiredError,
} from "./authorization";
import {
  ReintersectApiCircleMentionUnavailableError,
  ReintersectApiInvalidAssetReferenceError,
  ReintersectApiInvalidDocumentError,
  ReintersectApiInvalidEmojiNameError,
  ReintersectApiMentionUnavailableError,
  ReintersectApiUnsafeLinkError,
} from "./document";
import {
  ReintersectApiInvalidCursorError,
  ReintersectApiInvalidRequestError,
  ReintersectApiRateLimitExceededError,
} from "./request";
import {
  ReintersectApiCircleNotFoundError,
  ReintersectApiConversationNotFoundError,
  ReintersectApiFileNotFoundError,
  ReintersectApiReplyNestingLimitError,
  ReintersectApiReplyNotFoundError,
  ReintersectApiReplyNotOwnedError,
} from "./resource";
import {
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
} from "./service";

export const authenticationError = Schema.Union(
  ReintersectApiKeyMissingError,
  ReintersectApiKeyInvalidError,
  ReintersectApiKeyExpiredError,
);
export const authorizationError = Schema.Union(
  ReintersectApiInsufficientAccessError,
  ReintersectApiMemberInactiveError,
  ReintersectApiSubscriptionRequiredError,
);
export const requestError = Schema.Union(
  ReintersectApiInvalidRequestError,
  ReintersectApiInvalidCursorError,
  ReintersectApiRateLimitExceededError,
);
export const resourceError = Schema.Union(
  ReintersectApiCircleNotFoundError,
  ReintersectApiConversationNotFoundError,
  ReintersectApiReplyNotFoundError,
  ReintersectApiFileNotFoundError,
  ReintersectApiReplyNotOwnedError,
  ReintersectApiReplyNestingLimitError,
);
export const documentError = Schema.Union(
  ReintersectApiInvalidDocumentError,
  ReintersectApiMentionUnavailableError,
  ReintersectApiCircleMentionUnavailableError,
  ReintersectApiInvalidEmojiNameError,
  ReintersectApiUnsafeLinkError,
  ReintersectApiInvalidAssetReferenceError,
);
export const assetError = Schema.Union(
  ReintersectApiInvalidAssetNameError,
  ReintersectApiInvalidAssetMimeTypeError,
  ReintersectApiEmptyAssetError,
  ReintersectApiUploadFailedError,
);
export const serviceError = Schema.Union(
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
);
export const apiError = Schema.Union(
  authenticationError,
  authorizationError,
  requestError,
  resourceError,
  documentError,
  assetError,
  serviceError,
);
