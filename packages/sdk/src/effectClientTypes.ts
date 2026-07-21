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
import type { Effect } from "effect";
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
  ReintersectCircleConversationsInput,
  ReintersectCircleInput,
  ReintersectConversationInput,
  ReintersectConversationRepliesInput,
  ReintersectCreateReplyInput,
  ReintersectDocumentCallOptions,
  ReintersectFileDownload,
  ReintersectFileInput,
  ReintersectPageInput,
  ReintersectReplyInput,
  ReintersectSubrepliesInput,
  ReintersectUpdateReplyInput,
} from "./operationTypes";

/** Authenticated identity operations. */
export interface ReintersectIdentityService {
  /** Returns the user, member, workspace, and access attached to the API key. */
  readonly whoami: () => Effect.Effect<ReintersectIdentity, ReintersectIdentityWhoamiError>;
}

/** Circle discovery operations. */
export interface ReintersectCirclesService {
  /** Lists circles visible to the API key. */
  readonly list: (
    input?: ReintersectPageInput,
  ) => Effect.Effect<ReintersectCirclePage, ReintersectCirclesListError>;
  /** Gets one circle by slug. */
  readonly get: (
    input: ReintersectCircleInput,
  ) => Effect.Effect<ReintersectCircle, ReintersectCirclesGetError>;
}

/** Conversation discovery operations. */
export interface ReintersectConversationsService {
  /** Lists conversations in a circle. */
  readonly list: (
    input: ReintersectCircleConversationsInput,
  ) => Effect.Effect<ReintersectConversationPage, ReintersectConversationsListError>;
  /** Gets one conversation and its document content. */
  readonly get: (
    input: ReintersectConversationInput,
  ) => Effect.Effect<ReintersectConversation, ReintersectConversationsGetError>;
}

/** Reply reading and mutation operations. */
export interface ReintersectRepliesService {
  /** Lists top-level replies in a conversation. */
  readonly list: (
    input: ReintersectConversationRepliesInput,
  ) => Effect.Effect<ReintersectReplyPage, ReintersectRepliesListError>;
  /** Lists direct subreplies of a reply. */
  readonly listSubreplies: (
    input: ReintersectSubrepliesInput,
  ) => Effect.Effect<ReintersectReplyPage, ReintersectRepliesListSubrepliesError>;
  /** Gets one reply. */
  readonly get: (
    input: ReintersectReplyInput,
  ) => Effect.Effect<ReintersectReply, ReintersectRepliesGetError>;
  /** Renders JSX, uploads embedded assets, and creates a reply. */
  readonly create: (
    input: ReintersectCreateReplyInput,
    options?: ReintersectDocumentCallOptions,
  ) => Effect.Effect<ReintersectReply, ReintersectRepliesCreateError>;
  /** Renders JSX, uploads embedded assets, and replaces a reply's content. */
  readonly update: (
    input: ReintersectUpdateReplyInput,
    options?: ReintersectDocumentCallOptions,
  ) => Effect.Effect<ReintersectReply, ReintersectRepliesUpdateError>;
}

/** File metadata and download operations. */
export interface ReintersectFilesService {
  /** Gets file metadata and a short-lived download URL. */
  readonly get: (
    input: ReintersectFileInput,
  ) => Effect.Effect<ReintersectFile, ReintersectFilesGetError>;
  /** Gets fresh metadata and downloads the complete file as bytes. */
  readonly download: (
    input: ReintersectFileInput,
  ) => Effect.Effect<ReintersectFileDownload, ReintersectFilesDownloadError>;
}

/** Effect-native Reintersect client yielded from the {@link Reintersect} service tag. */
export interface ReintersectService {
  readonly identity: ReintersectIdentityService;
  readonly circles: ReintersectCirclesService;
  readonly conversations: ReintersectConversationsService;
  readonly replies: ReintersectRepliesService;
  readonly files: ReintersectFilesService;
}
