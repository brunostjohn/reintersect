import type { JSONContent } from "@tiptap/core";
import type { ChatReplyTarget, ChatSendInput, ChatSurface } from "@/components/chat/model/surface";
import type { EnrichedComposer } from "@/hooks/editor/useEnrichedComposer";
import type { KlipyGif } from "@/lib/gifs/types";
import type { ChatAttachments, ChatComposerDraft } from "./useChatAttachments";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { useLayoutEffect, useRef } from "react";
import { Alert } from "react-native";
import { chatSends } from "@/components/chat/model/chatSends";
import { useSurfaceSend } from "@/components/chat/model/surfaceHooks";
import { useResolveCustomEmojiShortcodes } from "@/components/emoji/useCustomEmojiSections";
import { draftHtml } from "@/hooks/editor/draftContent";
import { attachmentsReady } from "./chatAttachmentQueue";
import { draftSendInput, gifSendInput, hasMessageContent } from "./chatMessageContent";

interface UnsentMessage {
  readonly body: JSONContent;
  readonly draft: ChatComposerDraft;
}

export interface ChatComposerSendOptions {
  readonly surface: ChatSurface;
  readonly composer: EnrichedComposer;
  readonly attachments: ChatAttachments;
  readonly replyTo: ChatReplyTarget | null;
  readonly restoreHtml: (html: string) => void;
  readonly guard: (content: JSONContent, proceed: () => void) => void;
  readonly onDispatched: (input: ChatSendInput) => void;
  readonly onDraftSent: () => void;
}

const alertReadFailed = () =>
  Alert.alert(m.mobile_composer_read_failed_title(), m.mobile_composer_read_failed());

export const useChatComposerSend = ({
  surface,
  composer,
  attachments,
  replyTo,
  restoreHtml,
  guard,
  onDispatched,
  onDraftSent,
}: ChatComposerSendOptions) => {
  const resolveShortcodes = useResolveCustomEmojiShortcodes();
  const unsent = useRef(new Map<string, UnsentMessage>());
  const reading = useRef(false);
  const editorEmpty = useRef(composer.isEmpty);

  useLayoutEffect(() => {
    editorEmpty.current = composer.isEmpty;
  });

  const take = (id: string) => {
    const message = unsent.current.get(id);
    unsent.current.delete(id);

    return message;
  };

  const restore = ({ body, draft }: UnsentMessage) => {
    const html = draftHtml(body);
    if (editorEmpty.current && Option.isSome(html)) restoreHtml(html.value);

    attachments.putBack(draft);
  };

  const send = useSurfaceSend(surface, {
    onServerSettled: (id) => {
      const message = take(id);
      if (message) attachments.release(message.draft);
    },
    onServerFailure: (id) => {
      const message = take(id);
      if (message) restore(message);
    },
  });

  const dispatch = (input: ChatSendInput) => {
    chatSends.note(input.id, input.createdAt);
    send(input);
    onDispatched(input);
  };

  const canSend = attachments.isReady && (!composer.isEmpty || attachments.hasAttachments);

  const readBody = async () => {
    reading.current = true;
    try {
      return await composer.getContentForSubmit();
    } finally {
      reading.current = false;
    }
  };

  const commitDraft = (body: JSONContent) => {
    const draft = attachments.take();
    if (!(attachmentsReady(draft.items) && (hasMessageContent(body) || draft.items.length > 0))) {
      attachments.putBack(draft);
      return;
    }

    const id = createId();

    unsent.current.set(id, { body, draft });
    dispatch(
      draftSendInput({
        id,
        body: resolveShortcodes(body),
        attachments: draft.items,
        createdAt: Date.now(),
        replyTo,
      }),
    );
    composer.clear();
    onDraftSent();
  };

  const sendDraft = async () => {
    if (!canSend || reading.current) return;

    const body = await readBody();
    if (body === null) {
      alertReadFailed();
      return;
    }

    guard(body, () => commitDraft(body));
  };

  const sendGif = (gif: KlipyGif) =>
    dispatch(gifSendInput({ id: createId(), gif, createdAt: Date.now(), replyTo }));

  return { canSend, sendDraft, sendGif };
};
