import type { ConversationType } from "@reintersect/database/browser";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { AutoShareChoice } from "@reintersect/zero/mutations";
import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { createUlid } from "@reintersect/database/ulid";

export type AutoShareIntent = AutoShareChoice["_tag"];

interface BuildGenerationOptions {
  conversationId: string;
  conversationType?: ConversationType;
  text: string;
  model: ModelDetails;
  reasoningEffort?: ReasoningEffort;
  attachmentIds?: readonly string[];
  blocks?: ReadonlyArray<JSONContent>;
  autoShare?: AutoShareIntent;
}

const autoShareChoice = (intent: AutoShareIntent): AutoShareChoice =>
  intent === "share" ? { _tag: "share", shareId: createId() } : { _tag: "keepPrivate" };

export const promptContent = (text: string, blocks: ReadonlyArray<JSONContent> = []) => ({
  type: "doc",
  content: [
    ...(text || blocks.length === 0
      ? [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }]
      : []),
    ...blocks,
  ],
});

export const buildGenerationArgs = ({
  conversationId,
  conversationType,
  text,
  model,
  reasoningEffort,
  attachmentIds = [],
  blocks,
  autoShare,
}: BuildGenerationOptions) => {
  const now = Date.now();
  return {
    conversationId,
    streamId: createId(),
    eventId: createUlid(now),
    assistantMessageId: createId(),
    assistantEventId: createUlid(now + 1),
    participantId: createId(),
    startedAt: now,
    ...(conversationType && { conversationType }),
    modelProvider: model.provider,
    modelId: model.id,
    reasoningEffort: reasoningEffort ?? model.defaultReasoningEffort ?? model.reasoningEfforts?.[0],
    userMessage: {
      id: createId(),
      content: promptContent(text.trim(), blocks),
    },
    attachmentIds: [...attachmentIds],
    ...(autoShare && { autoShare: autoShareChoice(autoShare) }),
  };
};
