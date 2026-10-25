import type { TiptapController } from "@reintersect/tiptap-svelte";
import type { JSONContent } from "@tiptap/core";
import type { ComposerRestore } from "$lib/components/chatSurface/staged/types";
import type { InlineReplyTarget } from "$lib/components/circleChat/types";
import type { ChatComposerAttachments } from "./chatComposerAttachments.svelte";
import type { ChatUpload } from "./chatUpload.svelte";
import type { VoiceRecording } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { getDocStatus, trimJsonContent } from "@reintersect/tiptap-svelte";
import { untrack } from "svelte";
import { useStagedUploader } from "$lib/components/chatSurface/staged/stagedUploader.svelte";
import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
import { voiceUpload } from "./chatComposerAttachments.svelte";
import { hasMessageContent, withUploads } from "./chatMessageContent";
import { uploadNodes } from "./chatUpload.svelte";

const EMPTY_BODY: JSONContent = { type: "doc", content: [] };

export interface ChatComposerTarget {
  readonly replyTarget: InlineReplyTarget | null;
}

interface ChatComposerSendOptions {
  readonly target: () => ChatComposerTarget;
  readonly composerKey: () => string;
  readonly tiptap: TiptapController;
  readonly attachments: ChatComposerAttachments;
  readonly onDispatched: () => void;
}

export interface MemoSendOptions {
  readonly recording: VoiceRecording;
  readonly replyTarget: InlineReplyTarget | null;
}

interface UnsentMessage {
  readonly body: JSONContent;
  readonly uploads: ReadonlyArray<ChatUpload>;
}

const replyFor = (replyTarget: InlineReplyTarget | null) =>
  replyTarget?.kind === "message" ? replyTarget : null;

export const useChatComposerSend = ({
  target,
  composerKey,
  tiptap,
  attachments,
  onDispatched,
}: ChatComposerSendOptions) => {
  const unsent = new Map<string, UnsentMessage>();
  const staged = useStagedUploader();
  const { surface } = useChatInteraction();

  const putBack = ({ body, uploads }: ComposerRestore) => {
    if (!tiptap.isAttached) return;

    if (tiptap.isBlank && hasMessageContent(body)) tiptap.setContent(body);
    attachments.putBack(uploads);
  };

  const release = (id: string) => {
    const message = unsent.get(id);
    unsent.delete(id);

    if (message) attachments.release(message.uploads);
  };

  const restore = (id: string) => {
    const message = unsent.get(id);
    unsent.delete(id);

    if (message) putBack(message);
  };

  const send = surface.useSend({ onServerFailure: restore, onServerSettled: release });

  $effect(() => {
    const key = composerKey();

    return untrack(() =>
      staged.registerComposer(key, {
        isBlank: () => tiptap.isAttached && tiptap.isBlank && !attachments.hasAttachments,
        restore: putBack,
      }),
    );
  });

  const dispatch = (id: string, content: JSONContent) => {
    send({ id, content, createdAt: Date.now(), replyTo: replyFor(target().replyTarget) });
    onDispatched();
  };

  const stage = (body: JSONContent, uploads: ReadonlyArray<ChatUpload>) => {
    staged.stage({
      id: createId(),
      target: surface.stagedTarget,
      composerKey: composerKey(),
      body,
      replyToMessageId: replyFor(target().replyTarget)?.messageId,
      uploads,
      memo: false,
    });
    onDispatched();
  };

  const canSend = (status = getDocStatus(tiptap.editor.state.doc)) =>
    !attachments.hasFailed && (status.ready || (status.isEmpty && attachments.hasAttachments));

  const sendDraft = () => {
    if (!canSend()) return false;

    const body = trimJsonContent(tiptap.getJSON());
    if (!(hasMessageContent(body) || attachments.hasAttachments)) return false;

    const ready = attachments.isReady && !staged.queues(surface.stagedTarget);
    const uploads = attachments.take();
    const id = createId();

    if (ready) {
      unsent.set(id, { body, uploads });
      dispatch(id, withUploads(body, uploadNodes(uploads)));
    } else {
      stage(body, uploads);
    }
    tiptap.clear();

    return true;
  };

  const sendContent = (content: JSONContent) => dispatch(createId(), content);

  const sendMemo = ({ recording, replyTarget }: MemoSendOptions) =>
    staged.stage({
      id: createId(),
      target: surface.stagedTarget,
      composerKey: composerKey(),
      body: EMPTY_BODY,
      replyToMessageId: replyFor(replyTarget)?.messageId,
      uploads: [voiceUpload(recording)],
      memo: true,
    });

  return { canSend, sendDraft, sendContent, sendMemo };
};
