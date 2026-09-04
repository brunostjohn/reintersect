import type { AgentAttachment } from "$lib/effect";
import type { ComposerAttachment } from "./composerAttachments.svelte";
import { Array, Option } from "effect";

interface MergeRestoredOptions {
  readonly current: readonly ComposerAttachment[];
  readonly restored: readonly AgentAttachment[];
  readonly currentUserMessageId: string;
  readonly conversationId: string;
  readonly inFlightUserMessageIds: ReadonlySet<string>;
}

export interface RestoredDraft {
  readonly items: readonly ComposerAttachment[];
  readonly userMessageId: string;
  readonly discarded: readonly ComposerAttachment[];
}

const toComposerAttachment = (
  attachment: AgentAttachment,
  conversationId: string,
): ComposerAttachment => ({
  localId: attachment.id,
  conversationId,
  userMessageId: attachment.userMessageId,
  id: attachment.id,
  fileName: attachment.fileName,
  mimeType: attachment.mimeType,
  fileSize: attachment.fileSize,
  source: attachment.source === "agent" ? "picker" : attachment.source,
  status: attachment.status === "pending" ? "failed" : "uploaded",
  progress: attachment.status === "pending" ? 0 : 100,
});

export const mergeRestoredAttachments = ({
  current,
  restored,
  currentUserMessageId,
  conversationId,
  inFlightUserMessageIds,
}: MergeRestoredOptions): RestoredDraft => {
  const [discarded, kept] = Array.partition(
    current,
    (item) => item.conversationId === conversationId,
  );

  if (kept.length > 0) {
    return { items: kept, userMessageId: currentUserMessageId, discarded };
  }

  const adoptable = Array.filter(
    restored,
    (attachment) => !inFlightUserMessageIds.has(attachment.userMessageId),
  );
  const newest = Array.last(adoptable);

  if (Option.isNone(newest)) {
    return { items: kept, userMessageId: currentUserMessageId, discarded };
  }

  const { userMessageId } = newest.value;

  return {
    items: Array.filterMap(adoptable, (attachment) =>
      attachment.userMessageId === userMessageId
        ? Option.some(toComposerAttachment(attachment, conversationId))
        : Option.none(),
    ),
    userMessageId,
    discarded,
  };
};
