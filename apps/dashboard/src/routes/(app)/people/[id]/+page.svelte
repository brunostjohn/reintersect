<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { PageProps } from "./$types";
  import { createId } from "@paralleldrive/cuid2";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap/svelte";
  import { cn, IsPhone } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import { onMount } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import {
    BottomAccessories,
    MessageDisplay,
    MessagePartner,
    MessagesNotFound,
    TopAccessories,
  } from "$lib/components/dms";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useNotificationRead, useTitle, useTyping } from "$lib/hooks";
  import { useRealtimeActivity } from "$lib/realtimeActivity";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { editDrafts, messageEditKey } from "$lib/stores/editDrafts.svelte";
  import { standardErrorHandlerFactory } from "$lib/utils";

  const { data }: PageProps = $props();

  const toMemberId = $derived(data.id);

  const auth = useAuthContext();

  const personQuery = useZeroQuery(() => queries.people.person({ memberId: toMemberId }));
  useNotificationRead(() => NotificationKeys.conversation(toMemberId));

  const typing = useTyping(() => ({ kind: "message", memberId: toMemberId }));
  const realtimeActivity = useRealtimeActivity();
  $effect(() => realtimeActivity.registerViewingDm(toMemberId));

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
    display?.scrollToBottom();
  };

  const isPhone = new IsPhone();

  const tiptap = createTiptap({
    type: "messages",
    placeholder: "Type a message",
    disableDefaultExtensions: true,
    onSend: () => void handleSendMessage(),
    saveKey: () => `${auth.orgId}::${auth.memberId}::dms::${toMemberId}`,
    onContentChangeSync: () => {
      if (tiptap.isFocused) typing.startTyping();
    },
  });
  const readyToSend = tiptap.derived((editor) => getDocStatus(editor.state.doc).ready);

  const handleEditLastMessage = (event: KeyboardEvent) => {
    if (!tiptap.isBlank) return;

    const lastOwn = display?.getLastOwnMessage();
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

  let display = $state<ReturnType<typeof MessageDisplay> | null>(null);
  const appShell = useAppShellContext();

  onMount(() => {
    appShell.setShouldPadMainForTopbar(false);

    const focusFrame = isPhone.current
      ? undefined
      : requestAnimationFrame(() => {
          setTimeout(() => {
            if (!tiptap.editor.isDestroyed) tiptap.focus();
          });
        });

    return () => {
      if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
      appShell.setShouldPadMainForTopbar(true);
    };
  });

  const z = useZero();

  const createReaction = (messageId: string, reaction: string) => {
    z.mutate(
      mutators.messageReaction.create({
        emoji: reaction,
        messageId,
        id: createId(),
        createdAt: Date.now(),
      }),
    );
  };

  const removeReaction = (messageId: string, reaction: string) => {
    z.mutate(mutators.messageReaction.delete({ emoji: reaction, messageId }));
  };

  useTitle((titleStore) => {
    if (personQuery.current?.user) {
      titleStore.title = `${personQuery.current?.user.firstName} ${personQuery.current?.user.lastName} | Reintersect`;
    }
  });
</script>

<div class="relative flex h-full min-h-0 w-full flex-col overflow-hidden">
  <div
    class="absolute left-0 right-0 top-[var(--mobile-topbar-offset,0rem)] z-10 flex w-full items-center gap-2 border-b px-3 py-2 backdrop-blur-md backdrop-brightness-110 dark:backdrop-brightness-50 backdrop-saturate-150 transition-[top] duration-200 ease-out sm:p-4 lg:top-0"
  >
    <MessagePartner memberId={toMemberId} />
  </div>

  {#if personQuery.notFound}
    <MessagesNotFound />
  {:else}
    <div class="min-h-0 flex-1 pt-12 sm:pt-[73px]">
      {#key toMemberId}
        <MessageDisplay
          id={toMemberId}
          bind:this={display}
          name={personQuery.current?.user?.firstName ?? ""}
          {createReaction}
          {removeReaction}
        />
      {/key}
    </div>
  {/if}

  {#if personQuery.current}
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
            <Tiptap controller={tiptap} fuckYourPadding class="p-3" />
            <BottomAccessories
              {tiptap}
              readyToSend={readyToSend.current}
              onSendMessage={handleSendMessage}
            />
          </div>
        </div>
      </div>
    </div>
  {/if}
</div>
