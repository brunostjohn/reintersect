import { Schema } from "effect";
import {
  ReintersectApiEmptyAssetError,
  ReintersectApiInvalidAssetMimeTypeError,
  ReintersectApiInvalidAssetNameError,
  ReintersectApiUploadFailedError,
} from "./asset";
import {
  ReintersectApiCircleMentionUnavailableError,
  ReintersectApiInvalidAssetReferenceError,
  ReintersectApiInvalidDocumentError,
  ReintersectApiInvalidEmojiNameError,
  ReintersectApiMentionUnavailableError,
  ReintersectApiUnsafeLinkError,
} from "./document";
import { ReintersectApiInvalidCursorError, ReintersectApiInvalidRequestError } from "./request";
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

const base = Schema.Union(
  ReintersectApiInvalidRequestError,
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
);
const page = Schema.Union(base, ReintersectApiInvalidCursorError);
const document = Schema.Union(
  ReintersectApiInvalidDocumentError,
  ReintersectApiMentionUnavailableError,
  ReintersectApiCircleMentionUnavailableError,
  ReintersectApiInvalidEmojiNameError,
  ReintersectApiUnsafeLinkError,
  ReintersectApiInvalidAssetReferenceError,
);

export const identityWhoamiError = base;
export const circlesListError = page;
export const circlesGetError = Schema.Union(base, ReintersectApiCircleNotFoundError);
export const conversationsListError = Schema.Union(page, ReintersectApiCircleNotFoundError);
export const conversationsGetError = Schema.Union(base, ReintersectApiConversationNotFoundError);
export const repliesListError = Schema.Union(page, ReintersectApiConversationNotFoundError);
export const repliesListSubrepliesError = Schema.Union(page, ReintersectApiReplyNotFoundError);
export const repliesGetError = Schema.Union(base, ReintersectApiReplyNotFoundError);
export const repliesCreateError = Schema.Union(
  base,
  ReintersectApiConversationNotFoundError,
  ReintersectApiReplyNotFoundError,
  ReintersectApiReplyNestingLimitError,
  document,
);
export const repliesUpdateError = Schema.Union(
  base,
  ReintersectApiReplyNotFoundError,
  ReintersectApiReplyNotOwnedError,
  document,
);
export const filesUploadError = Schema.Union(
  base,
  ReintersectApiInvalidAssetNameError,
  ReintersectApiInvalidAssetMimeTypeError,
  ReintersectApiEmptyAssetError,
  ReintersectApiUploadFailedError,
);
export const filesGetError = Schema.Union(base, ReintersectApiFileNotFoundError);
