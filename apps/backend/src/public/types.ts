import type {
  ReintersectApiPrincipal,
  ReintersectDocument,
  ReintersectFileUpload,
  ReintersectMimeType,
} from "@reintersect/api";
import type { ActorIdentityRow, PrismaService } from "@reintersect/database";
import type { UploadLocation } from "@reintersect/database/generatedClient";
import type { PostCountsRow } from "@reintersect/database/turnState";
import type { Option, Redacted } from "effect";
import type { BetterAuth } from "#services/index";

export type ReintersectApiRequiredAccess = "read" | "readWrite";

export interface AuthenticateApiKeyOptions {
  readonly auth: BetterAuth;
  readonly db: PrismaService;
  readonly requiredAccess: ReintersectApiRequiredAccess;
  readonly token: Redacted.Redacted;
}

export type AuthorRow = ActorIdentityRow;

export interface CircleRow {
  readonly description: string | null;
  readonly emoji: string;
  readonly id: string;
  readonly image: string | null;
  readonly name: string;
  readonly slug: string;
}

interface ConversationFields {
  readonly author: AuthorRow | null;
  readonly content: unknown;
  readonly createdAt: Date;
  readonly id: string;
  readonly teamId: string;
  readonly title: unknown;
  readonly aiGeneratedTitle?: string | null;
  readonly updatedAt: Date;
}

export type ConversationRow = ConversationFields & PostCountsRow;

export interface ReplyRow {
  readonly author: AuthorRow | null;
  readonly authorId: string;
  readonly content: unknown;
  readonly createdAt: Date;
  readonly id: string;
  readonly postId: string;
  readonly repliesToId: string | null;
  readonly updatedAt: Date;
}

export interface IdMentionOccurrence {
  readonly id: string;
  readonly path: ReadonlyArray<string | number>;
  readonly reference: "id";
  readonly type: "person" | "circle" | "conversation";
}

export interface CircleSlugMentionOccurrence {
  readonly path: ReadonlyArray<string | number>;
  readonly reference: "slug";
  readonly slug: string;
  readonly type: "circle";
}

export type MentionOccurrence = IdMentionOccurrence | CircleSlugMentionOccurrence;

export interface DocumentNodeOccurrence {
  readonly node: Readonly<Record<string, unknown>>;
  readonly path: ReadonlyArray<string | number>;
}

export interface DocumentAssetOccurrence {
  readonly id: string;
  readonly kind: "file" | "image" | "video";
  readonly path: ReadonlyArray<string | number>;
}

export interface CustomEmojiOccurrence {
  readonly id: string;
  readonly name: string;
  readonly path: ReadonlyArray<string | number>;
}

export interface DocumentVideoMetadata {
  readonly durationMs: number | null;
  readonly aspectRatio: string | null;
}

export interface ResolvedDocumentAsset extends ReintersectFileUpload {
  readonly video: Option.Option<DocumentVideoMetadata>;
}

export interface PrepareReplyDocumentOptions {
  readonly existingReplyId?: string;
  readonly principal: ReintersectApiPrincipal;
}

export interface MemberDocumentAccessScope {
  readonly kind: "member";
  readonly workspaceId: string;
  readonly memberId: string;
}

export interface AppDocumentInstall {
  readonly installId: string;
  readonly workspaceId: string;
}

export interface AppDocumentAccessScope extends AppDocumentInstall {
  readonly kind: "app";
}

export type DocumentAccessScope = MemberDocumentAccessScope | AppDocumentAccessScope;

export interface ResolvedMention {
  readonly contextLabel: string | null;
  readonly emoji: string | null;
  readonly id: string;
  readonly text: string;
  readonly type: "person" | "circle" | "conversation";
}

export interface PreparedReplyDocument {
  readonly assetIds: ReadonlyArray<string>;
  readonly document: ReintersectDocument;
}

export interface UploadFileOptions {
  readonly fileId: string;
  readonly mimeType: ReintersectMimeType;
  readonly name: string;
  readonly path: string;
  readonly principal: ReintersectApiPrincipal;
  readonly size: number;
}

export interface ConsumeFileBandwidthOptions {
  readonly bytes: number;
  readonly operation: "download" | "upload";
  readonly principal: ReintersectApiPrincipal;
}

export interface FileRow {
  readonly bucket: string;
  readonly fileName: string;
  readonly fileSize: number;
  readonly id: string;
  readonly locationId: string | null;
  readonly member: { readonly organizationId: string };
  readonly memberId: string;
  readonly mimeType: string;
  readonly objectUrl: string;
  readonly status: string;
  readonly uploadLocation: UploadLocation | null;
}
