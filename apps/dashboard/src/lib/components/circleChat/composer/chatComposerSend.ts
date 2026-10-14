import type { TiptapController } from "@reintersect/tiptap-svelte";
import type { JSONContent } from "@tiptap/core";
import type { InlineReplyTarget } from "$lib/components/circleChat/types";
import type { ChatComposerAttachments, ChatComposerDraft } from "./chatComposerAttachments.svelte";
import { createId } from "@paralleldrive/cuid2";
import { getDocStatus, trimJsonContent } from "@reintersect/tiptap-svelte";
import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
import { draftUploadNodes } from "./chatComposerAttachments.svelte";
import { hasMessageContent, withUploads } from "./chatMessageContent";

export interface ChatComposerTarget {
  readonly replyTarget: InlineReplyTarget | null;
}

interface ChatComposerSendOptions {
  readonly target: () => ChatComposerTarget;
  readonly tiptap: TiptapController;
  readonly attachments: ChatComposerAttachments;
  readonly onDispatched: () => void;
}

interface UnsentMessage {
  readonly body: JSONContent;
  readonly draft: ChatComposerDraft;
}

export const useChatComposerSend = ({
  target,
  tiptap,
  attachments,
  onDispatched,
}: ChatComposerSendOptions) => {
  const unsent = new Map<string, UnsentMessage>();

  const release = (id: string) => {
    const message = unsent.get(id);
    unsent.delete(id);

    if (message) attachments.release(message.draft);
  };

  const restore = (id: string) => {
    const message = unsent.get(id);
    unsent.delete(id);
    if (!(message && tiptap.isAttached)) return;

    if (tiptap.isBlank) tiptap.setContent(message.body);
    attachments.putBack(message.draft);
  };

  const send = useChatInteraction().surface.useSend({
    onServerFailure: restore,
    onServerSettled: release,
  });

  const dispatch = (id: string, content: JSONContent) => {
    const { replyTarget } = target();

    send({
      id,
      content,
      createdAt: Date.now(),
      replyTo: replyTarget?.kind === "message" ? replyTarget : null,
    });
    onDispatched();
  };

  const canSend = (status = getDocStatus(tiptap.editor.state.doc)) =>
    attachments.isReady && (status.ready || (status.isEmpty && attachments.hasAttachments));

  const sendDraft = () => {
    if (!canSend()) return false;

    const body = trimJsonContent(tiptap.getJSON());
    if (!(hasMessageContent(body) || attachments.hasAttachments)) return false;

    const id = createId();
    const draft = attachments.take();

    unsent.set(id, { body, draft });
    dispatch(id, withUploads(body, draftUploadNodes(draft)));
    tiptap.clear();

    return true;
  };

  const sendContent = (content: JSONContent) => dispatch(createId(), content);

  return { canSend, sendDraft, sendContent };
};
