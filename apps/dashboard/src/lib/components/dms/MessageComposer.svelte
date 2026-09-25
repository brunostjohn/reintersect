<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { createTiptap, getDocStatus, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { IsPhone } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import { onMount } from "svelte";
  import { useZero } from "$lib/components/zero";
  import { useLocalEditorDraft, useTyping } from "$lib/hooks";
  import { editDrafts, messageEditKey } from "$lib/stores/editDrafts.svelte";
  import { standardErrorHandlerFactory } from "$lib/utils";
  import MessageComposerView from "./MessageComposerView.svelte";

  interface ConversationDisplay {
    scrollToBottom: () => void;
    getLastOwnMessage: () => { id: string; content: unknown } | undefined;
  }

  interface Props {
    toMemberId: string;
    display: () => ConversationDisplay | null;
  }

  const { toMemberId, display }: Props = $props();

  const z = useZero();
  const typing = useTyping(() => ({ kind: "message", memberId: toMemberId }));
  const isPhone = new IsPhone();

  const handleSendMessage = async () => {
    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    const trimmedContent = trimJsonContent(tiptap.getJSON());

    if (trimmedContent.content?.length === 0) return;

    const message = z.mutate(
      mutators.message.create({
        content: trimmedContent,
        toMemberId,
        id: createId(),
        createdAt: Date.now(),
        conversationId: createId(),
        reverseConversationId: createId(),
      }),
    );

    try {
      await message.client;
    } catch (e) {
      standardErrorHandlerFactory(m.dms_send_failed())(e);
    }
    message.server.catch(standardErrorHandlerFactory(m.dms_send_failed()));

    typing.stopTyping();
    tiptap.clear();
    display()?.scrollToBottom();
  };

  const tiptap = createTiptap({
    type: "messages",
    placeholder: m.dms_composer_placeholder(),
    editorClass: "p-3",
    disableDefaultExtensions: true,
    onSend: () => void handleSendMessage(),
    onContentChangeSync: () => {
      if (tiptap.isFocused) typing.startTyping();
    },
  });
  useLocalEditorDraft({ scope: "message", id: () => toMemberId, controller: tiptap });
  const readyToSend = tiptap.derived((editor) => getDocStatus(editor.state.doc).ready);

  const handleEditLastMessage = (event: KeyboardEvent) => {
    if (!tiptap.isBlank) return;

    const lastOwn = display()?.getLastOwnMessage();
    if (!lastOwn) return;

    event.preventDefault();
    event.stopPropagation();
    editDrafts.start(messageEditKey(lastOwn.id), lastOwn.content as JSONContent);
  };
  const editLastMessageHotkey = createHotkeyAttachment("ArrowUp", handleEditLastMessage, {
    ignoreInputs: false,
    preventDefault: false,
    stopPropagation: false,
  });

  onMount(() => {
    const focusFrame = isPhone.current
      ? undefined
      : requestAnimationFrame(() => {
          setTimeout(() => {
            if (!tiptap.editor.isDestroyed) tiptap.focus();
          });
        });

    return () => {
      if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
    };
  });
</script>

<MessageComposerView
  {tiptap}
  typers={typing.activeTypers}
  readyToSend={readyToSend.current}
  onSendMessage={handleSendMessage}
  {editLastMessageHotkey}
/>
