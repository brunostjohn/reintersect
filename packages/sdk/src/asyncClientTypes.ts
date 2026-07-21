import type {
  ReintersectCircle,
  ReintersectCirclePage,
  ReintersectConversation,
  ReintersectConversationPage,
  ReintersectFile,
  ReintersectIdentity,
  ReintersectReply,
  ReintersectReplyPage,
} from "@reintersect/api";
import type {
  ReintersectCirclesGetError,
  ReintersectCirclesListError,
  ReintersectConversationsGetError,
  ReintersectConversationsListError,
  ReintersectFilesDownloadError,
  ReintersectFilesGetError,
  ReintersectIdentityWhoamiError,
  ReintersectRepliesCreateError,
  ReintersectRepliesGetError,
  ReintersectRepliesListError,
  ReintersectRepliesListSubrepliesError,
  ReintersectRepliesUpdateError,
} from "./errorTypes";
import type {
  ReintersectAsyncCallOptions,
  ReintersectAsyncDocumentCallOptions,
  ReintersectCircleConversationsInput,
  ReintersectCircleInput,
  ReintersectConversationInput,
  ReintersectConversationRepliesInput,
  ReintersectCreateReplyInput,
  ReintersectFileDownload,
  ReintersectFileInput,
  ReintersectPageInput,
  ReintersectReplyInput,
  ReintersectResult,
  ReintersectSubrepliesInput,
  ReintersectUpdateReplyInput,
} from "./operationTypes";

type AsyncResult<A, E> = Promise<ReintersectResult<A, E>>;

/** Promise-based Reintersect client returned by {@link createReintersectClient}. */
export interface ReintersectAsyncClient {
  readonly identity: {
    /** Returns the identity and access attached to the API key. */
    readonly whoami: (
      options?: ReintersectAsyncCallOptions,
    ) => AsyncResult<ReintersectIdentity, ReintersectIdentityWhoamiError>;
  };
  readonly circles: {
    /** Lists circles visible to the API key. */
    readonly list: (
      input?: ReintersectPageInput,
      options?: ReintersectAsyncCallOptions,
    ) => AsyncResult<ReintersectCirclePage, ReintersectCirclesListError>;
    /** Gets one circle by slug. */
    readonly get: (
      input: ReintersectCircleInput,
      options?: ReintersectAsyncCallOptions,
    ) => AsyncResult<ReintersectCircle, ReintersectCirclesGetError>;
  };
  readonly conversations: {
    /** Lists conversations in a circle. */
    readonly list: (
      input: ReintersectCircleConversationsInput,
      options?: ReintersectAsyncCallOptions,
    ) => AsyncResult<ReintersectConversationPage, ReintersectConversationsListError>;
    /** Gets one conversation and its document content. */
    readonly get: (
      input: ReintersectConversationInput,
      options?: ReintersectAsyncCallOptions,
    ) => AsyncResult<ReintersectConversation, ReintersectConversationsGetError>;
  };
  readonly replies: {
    /** Lists top-level replies in a conversation. */
    readonly list: (
      input: ReintersectConversationRepliesInput,
      options?: ReintersectAsyncCallOptions,
    ) => AsyncResult<ReintersectReplyPage, ReintersectRepliesListError>;
    /** Lists direct subreplies of a reply. */
    readonly listSubreplies: (
      input: ReintersectSubrepliesInput,
      options?: ReintersectAsyncCallOptions,
    ) => AsyncResult<ReintersectReplyPage, ReintersectRepliesListSubrepliesError>;
    /** Gets one reply. */
    readonly get: (
      input: ReintersectReplyInput,
      options?: ReintersectAsyncCallOptions,
    ) => AsyncResult<ReintersectReply, ReintersectRepliesGetError>;
    /** Renders JSX, uploads embedded assets, and creates a reply. */
    readonly create: (
      input: ReintersectCreateReplyInput,
      options?: ReintersectAsyncDocumentCallOptions,
    ) => AsyncResult<ReintersectReply, ReintersectRepliesCreateError>;
    /** Renders JSX, uploads embedded assets, and replaces a reply's content. */
    readonly update: (
      input: ReintersectUpdateReplyInput,
      options?: ReintersectAsyncDocumentCallOptions,
    ) => AsyncResult<ReintersectReply, ReintersectRepliesUpdateError>;
  };
  readonly files: {
    /** Gets file metadata and a short-lived download URL. */
    readonly get: (
      input: ReintersectFileInput,
      options?: ReintersectAsyncCallOptions,
    ) => AsyncResult<ReintersectFile, ReintersectFilesGetError>;
    /** Gets fresh metadata and downloads the complete file as bytes. */
    readonly download: (
      input: ReintersectFileInput,
      options?: ReintersectAsyncCallOptions,
    ) => AsyncResult<ReintersectFileDownload, ReintersectFilesDownloadError>;
  };
  /** Releases resources owned by this client. */
  readonly close: () => Promise<void>;
  /** Releases resources when used with `await using`. */
  readonly [Symbol.asyncDispose]: () => Promise<void>;
}
