<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { createId } from "@paralleldrive/cuid2";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { cn, IsPhone } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import { onMount } from "svelte";
  import BottomAccessories from "$lib/components/dms/BottomAccessories.svelte";
  import TopAccessories from "$lib/components/dms/TopAccessories.svelte";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import { useZero } from "$lib/components/zero";
  import { useLocalEditorDraft, useTyping } from "$lib/hooks";
  import { editDrafts, messageEditKey } from "$lib/stores/editDrafts.svelte";
  import { standardErrorHandlerFactory } from "$lib/utils";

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
      standardErrorHandlerFactory("Failed to send message")(e);
    }
    message.server.catch(standardErrorHandlerFactory("Failed to send message"));

    typing.stopTyping();
    tiptap.clear();
    display()?.scrollToBottom();
  };

  const tiptap = createTiptap({
    type: "messages",
    placeholder: "Type a message",
    editorClass: "max-h-[min(40dvh,20rem)] overflow-y-auto overscroll-contain p-3",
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

<!-- eslint-disable-next-line svelte/valid-compile -->
<div
  class={cn(
    "align-center relative z-10 mb-0 w-full shrink-0 overflow-x-hidden px-0 pb-0 sm:px-4 sm:pb-[env(safe-area-inset-bottom)]",
  )}
  {@attach editLastMessageHotkey}
>
  <TypersWrapper
    typers={typing.activeTypers}
    containerClass="mx-auto w-[98%] rounded-lg rounded-b-none border border-b-0 border-muted-foreground/10 bg-muted/30 p-2"
  />
  <div
    class={cn(
      "flex w-full flex-col items-center justify-center border-t border-muted-foreground/10 shadow-lg shadow-black/20 sm:rounded-t-lg sm:border-l sm:border-r sm:border-muted-foreground/15",
      "bg-muted/30 backdrop-blur-lg backdrop-brightness-100 backdrop-saturate-150 transition-all",
      {
        "sm:border-muted-foreground/30": tiptap.isFocused,
      }
    )}
  >
    <div class="w-full px-0 pb-1 pt-0 sm:px-2 sm:pb-2 sm:pt-0">
      <TopAccessories {tiptap} />
      <div
        class="mx-1 rounded-xl bg-muted/35 backdrop-blur-md backdrop-brightness-105 dark:backdrop-brightness-75 sm:mx-0"
      >
        <Tiptap controller={tiptap} fuckYourPadding />
        <BottomAccessories
          {tiptap}
          readyToSend={readyToSend.current}
          onSendMessage={handleSendMessage}
        />
      </div>
    </div>
  </div>
</div>
