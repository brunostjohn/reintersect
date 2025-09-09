<script lang="ts">
  import { Avatar, Skeleton, SkeletonContext, cn } from "@reintersect/ui";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import { useEdenWebSocket, useSession, useTitleOverride, useTyping } from "$lib/hooks";
  import { useDebounce, watch } from "runed";
  import SuperJSON from "superjson";
  import type { PageProps } from "./$types";
  import { edenRaw, type InferOutput } from "$lib/backendClient";
  import { BottomAccessories, MessageDisplay, TopAccessories } from "$lib/components/dms";
  import { onMount, tick } from "svelte";
  import { useQueryClient, type InfiniteData } from "@tanstack/svelte-query";
  import { Sticker } from "@reintersect/ui/icons";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import { fly } from "svelte/transition";
  import { useZeroQuery } from "$lib/components/zero";
  import { person } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";

  const { data }: PageProps = $props();

  let editorFocused = $state(false);
  const toMemberId = $derived(data.id);

  const sessionQuery = useSession();
  const personQuery = useZeroQuery(() =>
    person(
      {
        memberId: $sessionQuery.data?.member?.id ?? "",
        orgId: $sessionQuery.data?.member?.organizationId ?? "",
        userId: $sessionQuery.data?.member?.userId ?? "",
      },
      toMemberId
    )
  );

  const typers = useTyping();
  const activeTypers = $derived(
    typers.getTypers().filter((typer) => typer != $sessionQuery.data?.member?.id)
  );

  const handleSendMessage = () => {
    if (editor?.isContentEmpty()) return;

    const trimmedContent = editor?.getTrimmedContent();

    if (!trimmedContent || trimmedContent.content?.length === 0) return;

    socket?.send({ type: "message", content: trimmedContent });
    editor?.clearContent();
    display?.scrollToBottom();
  };

  let editor: ReturnType<typeof Tiptap> | null = $state(null);
  let readyToSend = $state(false);

  const updateReadyToSend = useDebounce(() => {
    readyToSend = !editor?.isContentEmpty();
  }, 100);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      e.stopPropagation();
      handleSendMessage();
    }
  };

  const limit = $state(50);

  let getSocket = $state(() => edenRaw.message({ toMemberId }).listen.subscribe());

  watch(
    () => toMemberId,
    () => {
      typers.clear();
      getSocket = () => edenRaw.message({ toMemberId }).listen.subscribe();
    }
  );

  const queryClient = useQueryClient();

  const socket = useEdenWebSocket(
    () => getSocket,
    () => ({
      onMessage: async (_, { data: { type, ...rest } }) => {
        if (type !== "message" || !("message" in rest)) return;
        const message = rest.message as string;

        if (message.length === 0) return;

        // the types here are comically bad so i'll fix it in the silliest way possible
        const parsedMessage = SuperJSON.parse(message) as Parameters<
          Parameters<ReturnType<typeof getSocket>["subscribe"]>[0]
        >[0]["data"];
        if (!parsedMessage || typeof parsedMessage !== "object" || !("type" in parsedMessage))
          return;

        if (parsedMessage.type === "typing" || parsedMessage.type === "endTyping") {
          typers.update({ userId: parsedMessage.memberId, type: parsedMessage.type });
          return;
        }

        if (parsedMessage.type === "reaction") {
          const { reaction } = parsedMessage;
          const queryKey = ["messages", toMemberId];

          queryClient.setQueryData<InfiniteData<InferOutput["message"][":toMemberId"]["get"]>>(
            queryKey,
            (oldData) => {
              if (!oldData) return oldData;

              return {
                pages: oldData.pages.map((page) => {
                  return {
                    ...page,
                    messages: page.messages.map((message) =>
                      message.id === reaction.messageId
                        ? {
                            ...message,
                            reactions: [...message.reactions, reaction],
                          }
                        : message
                    ),
                  };
                }),
                pageParams: oldData.pageParams,
              };
            }
          );

          return;
        }

        if (parsedMessage.type === "removeReaction") {
          const { reaction } = parsedMessage;
          const queryKey = ["messages", toMemberId];

          queryClient.setQueryData<InfiniteData<InferOutput["message"][":toMemberId"]["get"]>>(
            queryKey,
            (oldData) => {
              if (!oldData) return oldData;

              return {
                pages: oldData.pages.map((page) => {
                  return {
                    ...page,
                    messages: page.messages.map((message) =>
                      message.id === reaction.messageId
                        ? {
                            ...message,
                            reactions: message.reactions.filter((r) => r.id !== reaction.id),
                          }
                        : message
                    ),
                  };
                }),
                pageParams: oldData.pageParams,
              };
            }
          );

          return;
        }

        if (parsedMessage.type === "message") {
          await queryClient.cancelQueries({ queryKey: ["messages", toMemberId] });
          display?.setPrepend(true);
          queryClient.setQueryData(
            ["messages", toMemberId],
            (oldData: {
              pages: { nextCursor: string; messages: { id: string }[] }[];
              pageParams: null[];
            }) => {
              const newMessage = parsedMessage.message;
              const firstPage = oldData.pages[0];

              if (firstPage.messages.some((message) => message.id === newMessage.id)) {
                return oldData;
              }

              // If first page exists and is under limit, add to it
              if (firstPage && firstPage.messages.length < limit) {
                return {
                  pages: [
                    {
                      messages: [newMessage, ...firstPage.messages],
                      nextCursor: null,
                    },
                    ...oldData.pages.slice(1),
                  ],
                  pageParams: oldData.pageParams,
                };
              }

              // Otherwise create a new page
              return {
                pages: [
                  {
                    messages: [newMessage],
                    nextCursor: null,
                  },
                  {
                    messages: oldData.pages[0].messages,
                    nextCursor: oldData.pages[0].messages[0].id,
                  },
                  ...oldData.pages.slice(1),
                ],
                pageParams: [null, ...oldData.pageParams],
              };
            }
          );

          display?.setPrepend(false);
          await queryClient.invalidateQueries({ queryKey: ["messages", toMemberId] });
        }
      },
    })
  );

  const untype = useDebounce(() => {
    if (hasSentTyping) {
      socket?.send({ type: "endTyping" });
      hasSentTyping = false;
    }
  }, 3000);

  let hasSentTyping = $state(false);

  const onKeyPress = () => {
    if (editorFocused && !hasSentTyping) {
      socket?.send({ type: "typing" });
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

  const createReaction = (messageId: string, reaction: string) => {
    socket?.send({ type: "reaction", messageId, reaction });
  };

  const removeReaction = (messageId: string, reaction: string) => {
    socket?.send({ type: "removeReaction", messageId, reaction });
  };

  const titleStore = useTitleOverride();

  watch(
    () => [personQuery.current],
    () => {
      if (!personQuery.current?.user) return;
      titleStore.title = `${personQuery.current?.user.firstName} ${personQuery.current?.user.lastName} | Reintersect`;
    }
  );

  onMount(() => {
    return () => {
      titleStore.clear();
    };
  });
</script>

<div class="relative flex h-full w-full flex-col">
  <div
    class="absolute left-0 right-0 top-0 z-10 flex w-full items-center gap-2 border-b p-4 backdrop-blur-md backdrop-brightness-50 backdrop-saturate-150"
  >
    {#if personQuery.details.type === "complete" && personQuery.current}
      <Avatar.Root class="size-10">
        <Avatar.Image
          src={wrapApollo(personQuery.current.user?.image)}
          alt={`${personQuery.current.user?.firstName} ${personQuery.current.user?.lastName}`}
        />
        <Avatar.Fallback class="text-sm">
          {personQuery.current.user?.firstName?.charAt(
            0
          )}{personQuery.current.user?.lastName?.charAt(0)}
        </Avatar.Fallback>
      </Avatar.Root>
      <div>
        <p class="mb-1 text-xl font-semibold leading-none">
          {personQuery.current.user?.firstName}
          {personQuery.current.user?.lastName}
        </p>
        {#if personQuery.current.subtitle}
          <p class="text-muted-foreground text-sm leading-none">{personQuery.current.subtitle}</p>
        {/if}
      </div>
    {:else}
      <Skeleton class="size-8 rounded-full" />
      <Skeleton class="h-4 w-24" />
    {/if}
  </div>

  {#if personQuery.details.type !== "complete"}
    <div class="relative flex w-full flex-col">
      <SkeletonContext group="people-conversation-skeleton" timeToShowMs={1000}>
        {#each Array(5) as _, i (i)}
          <div class="flex items-start gap-3 px-4 py-3">
            <Skeleton class="size-8 flex-shrink-0 rounded-full" />
            <div class="flex flex-1 flex-col gap-2">
              <Skeleton class="h-4 w-1/3 rounded" />
              <Skeleton class="h-3 w-2/3 rounded" />
              <Skeleton class="h-3 w-1/2 rounded" />
            </div>
          </div>
        {/each}
      </SkeletonContext>
    </div>
  {:else if personQuery.details.type === "complete" && !personQuery.current}
    <div
      class="z-0 h-full max-h-full min-h-full w-full max-w-full overflow-y-auto overflow-x-hidden"
    >
      <div class="flex h-[400px] flex-col items-center justify-center gap-2">
        <Sticker class="text-muted-foreground size-10" />
        <p class="text-muted-foreground max-w-sm text-center">
          {#if !personQuery.current}
            This person does not exist or has been deleted.
          {:else}
            <!-- unreachable? -->
            There was an error loading the conversation with this person. Please try again later, or
            make sure you are connected to the internet.
          {/if}
        </p>
      </div>
    </div>
  {:else}
    <MessageDisplay
      id={toMemberId}
      {limit}
      bind:this={display}
      name={personQuery.current?.user?.firstName ?? ""}
      isFetching={personQuery.details.type !== "complete"}
      {createReaction}
      {removeReaction}
    />
  {/if}

  <!-- eslint-disable-next-line svelte/valid-compile -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class={cn("align-center absolute bottom-0 left-0 right-0 z-10 m-4 mb-0 overflow-x-hidden")}
    onkeydown={handleKeyDown}
    onkeypress={onKeyPress}
    onkeyup={onKeyUp}
  >
    {#if activeTypers.length > 0}
      <div
        class="border-muted-foreground/10 bg-muted/30 mx-auto w-[98%] rounded-t-lg border-l border-r border-t p-2"
        transition:fly={{ y: 100 }}
      >
        <TypersWrapper typers={activeTypers} />
      </div>
    {/if}
    <div
      class={cn(
        "border-muted-foreground/10 flex flex-col items-center justify-center rounded-t-lg border-l border-r border-t",
        "bg-muted/30 w-full backdrop-blur-lg backdrop-brightness-100 backdrop-saturate-150 transition-all",
        {
          "border-muted-foreground/30": editorFocused,
        }
      )}
    >
      <TopAccessories editorRef={editor} />
      <div class="w-full px-2">
        <div class="bg-muted/35 rounded-t-xl backdrop-blur-md backdrop-brightness-75">
          <Tiptap
            placeholder="Type a message"
            disableDefaultExtensions
            fuckYourPadding
            placeholderOnlyFirstLine
            ignoreEnter
            onFocusChange={(focus) => (editorFocused = focus)}
            onContentChange={updateReadyToSend}
            class="p-3"
            type="messages"
            bind:this={editor}
          />
          <BottomAccessories editorRef={editor} {readyToSend} onSendMessage={handleSendMessage} />
        </div>
      </div>
    </div>
  </div>
</div>
