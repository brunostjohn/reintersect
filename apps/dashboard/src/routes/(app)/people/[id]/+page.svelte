<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { PageProps } from "./$types";
  import { createId } from "@paralleldrive/cuid2";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { getContentStatus, Tiptap } from "@reintersect/tiptap/svelte";
  import { cn } from "@reintersect/ui";
  import { useDebounce } from "runed";
  import { onMount, tick } from "svelte";
  import { fly } from "svelte/transition";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import {
    BottomAccessories,
    MessageDisplay,
    MessagePartner,
    MessagesNotFound,
    TopAccessories,
  } from "$lib/components/dms";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useTitle, useTyping } from "$lib/hooks";
  import { editDrafts, messageEditKey } from "$lib/stores/editDrafts.svelte";
  import { standardErrorHandlerFactory } from "$lib/utils";

  const { data }: PageProps = $props();

  let editorFocused = $state(false);
  const toMemberId = $derived(data.id);

  const auth = useAuthContext();

  const personQuery = useZeroQuery(() => queries.people.person({ memberId: toMemberId }));

  const typers = useTyping();
  const activeTypers = $derived(typers.getTypers().filter((typer) => typer !== auth.memberId));

  const handleSendMessage = async () => {
    if (editor?.isContentEmpty()) return;
    const { ready } = getContentStatus(editor?.getContent() as JSONContent);
    if (!ready) return;

    const trimmedContent = editor?.getTrimmedContent();

    if (!trimmedContent || trimmedContent.content?.length === 0) return;

    const message = z.mutate(
      mutators.message.create({
        content: trimmedContent,
        toMemberId,
        id: createId(),
      }),
    );

    try {
      await message.client;
    } catch (e) {
      standardErrorHandlerFactory("Failed to send message")(e);
    }
    message.server.catch(standardErrorHandlerFactory("Failed to send message"));

    editor?.clearContent();
    display?.scrollToBottom();
  };

  let editor: ReturnType<typeof Tiptap> | null = $state(null);
  let readyToSend = $state(false);

  const updateReadyToSend = useDebounce(() => {
    if (!editor) return;
    const { ready } = getContentStatus(editor.getContent() as JSONContent);
    readyToSend = ready;
  }, 100);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      e.stopPropagation();
      handleSendMessage();
    }
    if (e.key === "ArrowUp" && editor?.isContentEmpty()) {
      const lastOwn = display?.getLastOwnMessage();
      if (lastOwn) {
        e.preventDefault();
        e.stopPropagation();
        editDrafts.start(messageEditKey(lastOwn.id), lastOwn.content as JSONContent);
      }
    }
  };

  const untype = useDebounce(() => {
    if (hasSentTyping) {
      //socket?.send({ type: "endTyping" });
      hasSentTyping = false;
    }
  }, 3000);

  let hasSentTyping = $state(false);

  const onKeyPress = () => {
    if (editorFocused && !hasSentTyping) {
      //socket?.send({ type: "typing" });
      hasSentTyping = true;
    }
  };
  const onKeyUp = () => {
    if (hasSentTyping) {
      untype();
    }
  };

  let display = $state<ReturnType<typeof MessageDisplay> | null>(null);

  onMount(() => {
    tick().then(() => {
      editor?.focusEditor();
    });
  });

  const z = useZero();

  const createReaction = (messageId: string, reaction: string) => {
    z.mutate(mutators.messageReaction.create({ emoji: reaction, messageId, id: createId() }));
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

<div class="relative flex h-full w-full flex-col">
  <div
    class="absolute left-0 right-0 top-0 z-10 flex w-full items-center gap-2 border-b p-4 backdrop-blur-md backdrop-brightness-50 backdrop-saturate-150"
  >
    <MessagePartner memberId={toMemberId} />
  </div>

  {#if personQuery.notFound}
    <MessagesNotFound />
  {:else}
    <MessageDisplay
      id={toMemberId}
      bind:this={display}
      name={personQuery.current?.user?.firstName ?? ""}
      {createReaction}
      {removeReaction}
    />
  {/if}

  {#if personQuery.current}
    <!-- eslint-disable-next-line svelte/valid-compile -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class={cn("align-center absolute bottom-0 left-0 right-0 z-10 px-4 mb-0 overflow-x-hidden")}
      onkeydown={handleKeyDown}
      onkeypress={onKeyPress}
      onkeyup={onKeyUp}
    >
      {#if activeTypers.length > 0}
        <div
          class="mx-auto w-[98%] rounded-t-lg border-l border-r border-t border-muted-foreground/10 bg-muted/30 p-2"
          transition:fly={{ y: 100 }}
        >
          <TypersWrapper typers={activeTypers} />
        </div>
      {/if}
      <div
        class={cn(
          "flex flex-col items-center justify-center rounded-t-lg border-l border-r border-t border-muted-foreground/10",
          "w-full bg-muted/30 backdrop-blur-lg backdrop-brightness-100 backdrop-saturate-150 transition-all",
          {
            "border-muted-foreground/30": editorFocused,
          }
        )}
      >
        <TopAccessories editorRef={editor} />
        <div class="w-full px-2">
          <div class="rounded-t-xl bg-muted/35 backdrop-blur-md backdrop-brightness-75">
            <Tiptap
              placeholder="Type a message"
              disableDefaultExtensions
              fuckYourPadding
              ignoreEnter
              onFocusChange={(focus) => (editorFocused = focus)}
              onContentChange={updateReadyToSend}
              class="p-3"
              type="messages"
              saveKey={`${auth.orgId}::${auth.memberId}::dms::${toMemberId}`}
              bind:this={editor}
            />
            <BottomAccessories editorRef={editor} {readyToSend} onSendMessage={handleSendMessage} />
          </div>
        </div>
      </div>
    </div>
  {/if}
</div>
