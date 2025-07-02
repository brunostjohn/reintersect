<script lang="ts">
  import { Avatar, cn, Skeleton } from "@reintersect/ui";
  import type { JSONContent } from "@tiptap/core";
  import { useDebounce } from "runed";
  import SuperJSON from "superjson";
  import type { PageProps } from "./$types";
  import { Tiptap } from "@reintersect/ui";
  import { eden, edenMutate } from "$lib/backendClient";
  import { reactiveQueryArgs, useEdenWebSocket } from "$lib/hooks";
  import { BottomAccessories, MessageDisplay, TopAccessories } from "$lib/components/dms";
  import { onMount, tick, untrack } from "svelte";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { Sticker } from "@reintersect/ui/icons";

  const { data }: PageProps = $props();

  let editorFocused = $state(false);

  const toMemberId = $derived(data.id);
  const personQuery = eden.people(reactiveQueryArgs(() => ({ id: toMemberId }))).get.createQuery();

  const ACCEPTED_TYPES = ["paragraph", "text", "hardBreak"];

  const isEmptyBlock = (block: JSONContent) => {
    if (!ACCEPTED_TYPES.includes(block.type ?? "")) return false;
    if (
      !("content" in block) ||
      !block.content?.length ||
      (block.type === "text" && (!("text" in block) || block.text?.trim().length === 0))
    )
      return true;
    // Check if content is just a single hard break
    return block.content.length === 1 && block.content[0].type === "hardBreak";
  };

  const trimContentArray = (contentArray: JSONContent[]) => {
    if (!contentArray?.length) return contentArray;

    // Find first non-empty block from start
    let startIndex = 0;
    while (startIndex < contentArray.length && isEmptyBlock(contentArray[startIndex])) {
      startIndex += 1;
    }

    // Find first non-empty block from end
    let endIndex = contentArray.length - 1;
    while (endIndex > startIndex && isEmptyBlock(contentArray[endIndex])) {
      endIndex -= 1;
    }

    return contentArray.slice(startIndex, endIndex + 1);
  };
  const trimBlockStart = (blockToTrim: JSONContent) => {
    const block = structuredClone($state.snapshot(blockToTrim));

    if (block.type !== "paragraph" || !block.content?.length) {
      return block;
    }

    while (true) {
      if (block.content.at(0)?.type === "hardBreak") {
        block.content.shift();
      } else if (block.content.at(0)?.type === "text") {
        block.content[0].text = block.content[0].text!.trimStart();
        if (block.content[0].text.length) {
          break;
        }

        block.content.shift();
      } else {
        break;
      }
    }

    return block;
  };

  const trimBlockEnd = (blockToTrim: JSONContent) => {
    const block = structuredClone($state.snapshot(blockToTrim));

    if (block.type !== "paragraph" || !block.content?.length) {
      return block;
    }

    while (
      block.content.at(-1)?.type === "hardBreak" ||
      block.content.at(-1)?.text?.trim() === ""
    ) {
      block.content.pop();
    }

    const lastContent = block.content.at(-1);
    if (lastContent?.type === "text") {
      lastContent.text = lastContent.text?.trim();
    }

    return block;
  };

  const trimJsonContent = (content: JSONContent) => {
    if (!content?.content) return content;

    const trimmedContent = trimContentArray(content.content);

    if (trimmedContent.length) {
      trimmedContent[0] = trimBlockStart(trimmedContent[0]);
    }

    if (trimmedContent.at(-1)) {
      trimmedContent[trimmedContent.length - 1] = trimBlockEnd(trimmedContent.at(-1)!);

      // If the last block is empty after trimming, remove it
      if (isEmptyBlock(trimmedContent.at(-1)!)) {
        trimmedContent.pop();
      }
    }

    return {
      ...content,
      content: trimmedContent,
    };
  };

  const handleSendMessage = () => {
    if (!readyToSend) return;

    socket?.send({ type: "message", content: trimmedContent });
    editor?.clearContent();
  };
  let content = $state<JSONContent | null>(null);
  const trimmedContent = $derived(trimJsonContent(content ?? {}));
  const readyToSend = $derived(
    content !== null && trimmedContent?.content && trimmedContent?.content?.length !== 0
  );

  let editor: ReturnType<typeof Tiptap> | null = $state(null);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey && readyToSend) {
      e.preventDefault();
      e.stopPropagation();
      handleSendMessage();
    }
  };

  const utils = eden.getUtils();
  const limit = $state(50);

  let getSocket = $state(() => edenMutate.message({ toMemberId }).index.subscribe());
  $effect(() => {
    if (toMemberId) {
      untrack(() => {
        getSocket = () => edenMutate.message({ toMemberId }).index.subscribe();
      });
    }
  });

  const queryClient = useQueryClient();

  const socket = useEdenWebSocket(
    () => getSocket,
    () => ({
      onMessage: async (_, { data: { message } }) => {
        const parsedMessage = SuperJSON.parse(message);
        if (!parsedMessage || typeof parsedMessage !== "object" || !("type" in parsedMessage))
          return;

        if (parsedMessage.type === "message") {
          await queryClient.cancelQueries({ queryKey: ["messages", toMemberId] });
          display?.setPrepend(true);
          queryClient.setQueryData(
            ["messages", toMemberId],
            (oldData: {
              pages: { nextCursor: string; messages: { id: string }[] }[];
              pageParams: null[];
            }) => {
              // @ts-expect-error - badly typed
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
  }, 1000);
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
</script>

<div class="relative flex h-full w-full flex-col">
  <div
    class="absolute left-0 right-0 top-0 z-10 flex w-full items-center gap-2 border-b p-4 backdrop-blur-md backdrop-brightness-50 backdrop-saturate-150"
  >
    {#if $personQuery?.data}
      <Avatar.Root class="size-10">
        <Avatar.Image
          src={$personQuery?.data.user.imageUrl}
          alt={`${$personQuery?.data.user.firstName} ${$personQuery?.data.user.lastName}`}
        />
        <Avatar.Fallback class="text-sm">
          {$personQuery?.data.user.firstName?.charAt(0)}{$personQuery?.data.user.lastName?.charAt(
            0
          )}
        </Avatar.Fallback>
      </Avatar.Root>
      <p class="text-xl font-semibold">
        {$personQuery?.data.user.firstName}
        {$personQuery?.data.user.lastName}
      </p>
    {:else}
      <Skeleton class="size-8 rounded-full" />
      <Skeleton class="h-4 w-24" />
    {/if}
  </div>

  {#if $personQuery?.isFetching}
    <div class="relative flex w-full flex-col">
      {#each Array(5) as _, i}
        <div class="flex items-start gap-3 px-4 py-3">
          <Skeleton class="size-8 flex-shrink-0 rounded-full" />
          <div class="flex flex-1 flex-col gap-2">
            <Skeleton class="h-4 w-1/3 rounded" />
            <Skeleton class="h-3 w-2/3 rounded" />
            <Skeleton class="h-3 w-1/2 rounded" />
          </div>
        </div>
      {/each}
    </div>
  {:else if $personQuery?.isError}
    <div
      class="z-0 h-full max-h-full min-h-full w-full max-w-full overflow-y-auto overflow-x-hidden"
    >
      <div class="flex h-[400px] flex-col items-center justify-center gap-2">
        <Sticker class="text-muted-foreground size-10" />
        <p class="text-muted-foreground max-w-sm text-center">
          {#if $personQuery?.error.status === 404}
            This person does not exist or has been deleted.
          {:else}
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
      name={$personQuery?.data?.user.firstName ?? ""}
      isFetching={$personQuery?.isFetching}
    />
  {/if}

  <!-- eslint-disable-next-line svelte/valid-compile -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class={cn(
      "align-center border-muted-foreground/30 bg-muted/30 absolute bottom-0 left-0 right-0 z-10 m-4 mb-0",
      "border-muted-foreground/10 flex flex-col items-center justify-center rounded-t-lg border-l border-r border-t",
      "backdrop-blur-lg backdrop-brightness-100 backdrop-saturate-150 transition-all",
      {
        "border-muted-foreground/30": editorFocused,
      }
    )}
    onkeydown={handleKeyDown}
    onkeypress={onKeyPress}
    onkeyup={onKeyUp}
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
          onContentChange={(newContent) => (content = newContent)}
          class="p-3"
          bind:this={editor}
        />
        <BottomAccessories editorRef={editor} />
      </div>
    </div>
  </div>
</div>
