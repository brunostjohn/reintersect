import type { JSONContent } from "@tiptap/core";
import type { Effect, Option } from "effect";
import type { ChatUpload } from "$lib/components/circleChat/composer/chatUpload.svelte";
import type { FileDetails } from "$lib/components/circleChat/composer/chatUploadNodes";
import type {
  ChatAttachmentKind,
  ChatComposerAttachment,
  VoiceRecording,
} from "$lib/components/circleChat/composer/types";
import type {
  StagedMessageGone,
  StagedRequestRejected,
  StagedRequestUnreachable,
} from "./stagedApi";
import type { StagedLiveUploadFailed } from "./stagedPipeline";
import type { StagedStoreUnavailable } from "./stagedStore";

export type StagedTarget =
  | { readonly kind: "circle"; readonly teamId: string; readonly postId: string | undefined }
  | { readonly kind: "direct"; readonly toMemberId: string };

export type StagedKind = StagedTarget["kind"];

export interface StagedSend {
  readonly id: string;
  readonly target: StagedTarget;
  readonly composerKey: string;
  readonly body: JSONContent;
  readonly replyToMessageId: string | undefined;
  readonly uploads: ReadonlyArray<ChatUpload>;
  readonly memo: boolean;
}

export interface ComposerRestore {
  readonly body: JSONContent;
  readonly uploads: ReadonlyArray<ChatUpload>;
}

export interface StagedComposer {
  readonly isBlank: () => boolean;
  readonly restore: (restore: ComposerRestore) => void;
}

export interface StagedDiscard {
  readonly messageId: string;
  readonly kind: StagedKind;
}

export interface StagedEntryFile {
  readonly localId: string;
  readonly kind: ChatAttachmentKind;
  readonly blob: Blob;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly excerpt?: string;
  readonly lineCount?: number;
  readonly durationMs?: number;
  readonly voice?: Omit<VoiceRecording, "file">;
  readonly details?: FileDetails;
  readonly uploadedId?: string;
  readonly node?: JSONContent;
  readonly failed?: boolean;
}

export interface StagedConversationIds {
  readonly conversationId: string;
  readonly reverseConversationId: string;
}

export type StagedEntryState = "pending" | "failed" | "gone";

export interface StagedEntry {
  readonly messageId: string;
  readonly memberId: string;
  readonly target: StagedTarget;
  readonly composerKey: string;
  readonly body: JSONContent;
  readonly replyToMessageId: string | undefined;
  readonly memo: boolean;
  readonly product: string;
  readonly sentAt: number;
  readonly order: number;
  readonly queue: string;
  readonly conversationIds: StagedConversationIds | undefined;
  readonly files: ReadonlyArray<StagedEntryFile>;
  readonly state: StagedEntryState;
  readonly confirmedAt?: number;
}

export type StagedStatusKind =
  | "publishing"
  | "published"
  | "failed"
  | "deferred"
  | "updated"
  | "gone";

export interface StagedStatusEvent {
  readonly kind: StagedStatusKind;
  readonly messageId: string;
}

export interface StagedProgressEvent {
  readonly kind: "progress";
  readonly messageId: string;
  readonly localId: string;
  readonly progress: number;
}

export type StagedEvent = StagedStatusEvent | StagedProgressEvent;

export type StagedTileUpload = Pick<
  ChatComposerAttachment,
  "status" | "progress" | "previewUrl" | "posterUrl"
>;

export type StagedRunOutcome = "published" | "waiting" | "failed" | "deferred" | "gone" | "held";

export type StagedRowState =
  | "uploading"
  | "publishing"
  | "queued"
  | "failed"
  | "notSent"
  | "failedElsewhere";

export interface StagedStoreShape {
  readonly get: (
    messageId: string,
  ) => Effect.Effect<Option.Option<StagedEntry>, StagedStoreUnavailable>;
  readonly list: Effect.Effect<ReadonlyArray<StagedEntry>, StagedStoreUnavailable>;
  readonly put: (entry: StagedEntry) => Effect.Effect<void, StagedStoreUnavailable>;
  readonly update: (
    messageId: string,
    change: (entry: StagedEntry) => StagedEntry,
  ) => Effect.Effect<Option.Option<StagedEntry>, StagedStoreUnavailable>;
  readonly take: (
    messageId: string,
  ) => Effect.Effect<Option.Option<StagedEntry>, StagedStoreUnavailable>;
  readonly deviceId: Effect.Effect<string, StagedStoreUnavailable>;
  readonly activeMember: Effect.Effect<Option.Option<string>, StagedStoreUnavailable>;
  readonly setActiveMember: (memberId: string) => Effect.Effect<void, StagedStoreUnavailable>;
  readonly markPublished: (
    messageId: string,
    publishedAt: number,
  ) => Effect.Effect<void, StagedStoreUnavailable>;
  readonly published: (
    since: number,
  ) => Effect.Effect<ReadonlyArray<string>, StagedStoreUnavailable>;
}

export interface StagedPublishedMark {
  readonly messageId: string;
  readonly publishedAt: number;
}

export type StagedRequestError =
  | StagedRequestRejected
  | StagedRequestUnreachable
  | StagedMessageGone;

export interface StagedUploadRequest {
  readonly file: StagedEntryFile;
  readonly product: string;
  readonly onProgress: (progress: number) => Effect.Effect<void>;
}

export interface StagedPublishRequest {
  readonly messageId: string;
  readonly kind: StagedKind;
  readonly content: JSONContent;
  readonly conversationIds: StagedConversationIds | undefined;
  readonly product: string;
}

export interface StagedDropRequest {
  readonly messageId: string;
  readonly product: string;
}

export interface StagedMarkFailedRequest {
  readonly messageId: string;
  readonly failedLocalIds: ReadonlyArray<string>;
  readonly product: string;
}

export interface StagedApiShape {
  readonly upload: (request: StagedUploadRequest) => Effect.Effect<string, StagedRequestError>;
  readonly publish: (request: StagedPublishRequest) => Effect.Effect<void, StagedRequestError>;
  readonly drop: (request: StagedDropRequest) => Effect.Effect<void, StagedRequestError>;
  readonly markFailed: (
    request: StagedMarkFailedRequest,
  ) => Effect.Effect<void, StagedRequestError>;
}

export interface StagedEventsShape {
  readonly publish: (event: StagedEvent) => Effect.Effect<void>;
}

export interface StagedLiveUploadsShape {
  readonly adopt: (
    messageId: string,
    file: StagedEntryFile,
  ) => Option.Option<Effect.Effect<JSONContent, StagedLiveUploadFailed>>;
}
