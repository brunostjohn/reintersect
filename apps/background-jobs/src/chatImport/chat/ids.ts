import type { ChatImportProvider } from "#chatImport/types";
import { createHash } from "node:crypto";
import { deterministicUlid } from "@reintersect/database/ulid";

const HASHED_ID_LENGTH = 24;

export interface ImportSourceScope {
  readonly provider: ChatImportProvider;
  readonly sourceWorkspaceId: string | null;
  readonly importId: string;
}

export interface ImportedMessageIdentity {
  readonly scope: ImportSourceScope;
  readonly teamId: string;
  readonly sourceChannelId: string;
  readonly sourceMessageId: string;
}

const hashed = (seed: string) =>
  `c${createHash("sha256").update(seed).digest("hex").slice(0, HASHED_ID_LENGTH)}`;

export const sourceScopeKey = ({ provider, sourceWorkspaceId, importId }: ImportSourceScope) =>
  `${provider}/${sourceWorkspaceId ?? `import:${importId}`}`;

export const importedCommentId = ({
  scope,
  teamId,
  sourceChannelId,
  sourceMessageId,
}: ImportedMessageIdentity) =>
  hashed(`${sourceScopeKey(scope)}/${teamId}/${sourceChannelId}/${sourceMessageId}`);

export interface ImportedEntryIdOptions {
  readonly createdAtMs: number;
  readonly commentId: string;
}

export const importedEntryId = ({ createdAtMs, commentId }: ImportedEntryIdOptions) =>
  deterministicUlid(createdAtMs, `chat-import:${commentId}`);

export interface ImportedReactionIdOptions {
  readonly commentId: string;
  readonly emoji: string;
  readonly actorId: string;
}

export const importedReactionId = ({ commentId, emoji, actorId }: ImportedReactionIdOptions) =>
  hashed(`reaction/${commentId}/${emoji}/${actorId}`);

export interface ImportedConversationOptions {
  readonly scope: ImportSourceScope;
  readonly teamId: string;
  readonly sourceChannelId: string;
  readonly conversation: string;
}

export const importedConversationRequestKey = ({
  scope,
  teamId,
  sourceChannelId,
  conversation,
}: ImportedConversationOptions) =>
  `chat-import:${sourceScopeKey(scope)}:${teamId}:${sourceChannelId}:${conversation}`;
