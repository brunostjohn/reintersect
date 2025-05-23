<script lang="ts">
  import { Avatar, cn, Skeleton, Tooltip } from "@reintersect/ui";
  import { SendHorizonal } from "@reintersect/ui/icons";
  import type { JSONContent } from "@tiptap/core";
  import type { Treaty } from "@elysiajs/eden";
  import { useDebounce } from "runed";
  import SuperJSON from "superjson";
  import { untrack } from "svelte";
  import { captureException } from "@sentry/sveltekit";
  import { toast } from "svelte-sonner";
  import type { PageProps } from "./$types";
  import { Tiptap } from "$lib/components/ui";
  import { eden, edenMutate } from "$lib/backendClient";
  import { AutoScroll, reactiveQueryArgs } from "$lib/hooks";
  import type { App } from "@/app";
  import { BottomAccessories, MessageDisplay, TopAccessories } from "$lib/components/dms";
  import { dev } from "$app/environment";

  const { data }: PageProps = $props();

  let editorFocused = $state(false);

  const personQuery = eden.people(reactiveQueryArgs(() => ({ id: data.id }))).get.createQuery();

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

  const trimJsonContent = (content: JSONContent) => {
    if (!content?.content) return content;

    return {
      ...content,
      content: trimContentArray(content.content),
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
    content !== null &&
      "content" in (trimmedContent?.content?.[0] ?? {}) &&
      trimmedContent?.content?.length !== 0
  );

  let editor: ReturnType<typeof Tiptap> | null = $state(null);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey && readyToSend) {
      e.preventDefault();
      e.stopPropagation();
      handleSendMessage();
    }
  };

  let socket: ReturnType<typeof makeSocket> | null = null;
  let socketOpen = $state(false);
  let retries = $state(0);
  const makeSocket = (id: string) => edenMutate.message({ toMemberId: id }).index.subscribe();
  const getSocket = (id: string) => {
    socket = makeSocket(id);
    return initSocket();
  };

  const utils = eden.getUtils();
  const limit = $state(50);

  const initSocket = () => {
    const socketOnMessage = async ({
      data: { message },
    }: Treaty.OnMessage<
      App["_routes"]["message"][":toMemberId"]["index"]["subscribe"]["response"]
    >) => {
      const parsedMessage = SuperJSON.parse(message);
      if (!parsedMessage || typeof parsedMessage !== "object" || !("type" in parsedMessage)) return;

      if (parsedMessage.type === "message") {
        utils.message({ toMemberId: data.id }).get.cancel({ limit });
        display?.setPrepend(true);
        // @ts-expect-error - badly typed
        utils.message({ toMemberId: data.id }).get.setData({ limit }, (old) => {
          if (!old) return old;

          // @ts-expect-error - badly typed
          const newMessage = parsedMessage.message;
          // @ts-expect-error - badly typed
          const firstPage = old.pages[0];

          // If first page exists and is under limit, add to it
          if (firstPage && firstPage.messages.length < limit) {
            return {
              pages: [
                {
                  messages: [newMessage, ...firstPage.messages],
                  nextCursor: firstPage.nextCursor,
                },
                // @ts-expect-error - badly typed
                ...old.pages.slice(1),
              ],
              // @ts-expect-error - badly typed
              pageParams: [newMessage.id, ...old.pageParams.slice(1)],
            };
          }

          // Otherwise create a new page
          return {
            pages: [
              {
                messages: [newMessage],
                nextCursor: newMessage.id,
              },
              // @ts-expect-error - badly typed
              ...old.pages,
            ],
            // @ts-expect-error - badly typed
            pageParams: [newMessage.id, ...old.pageParams],
          };
        });
        display?.setPrepend(false);
        utils.message({ toMemberId: data.id }).get.invalidate({ limit });
        utils.message({ toMemberId: data.id }).get.refetch({ limit });
      }
    };
    const socketOnError = (e: Event) => {
      if (dev) console.error(e);
      captureException(e);
      socket?.close();
      retries += 1;
      if (retries > 3) {
        toast.error("Failed to send message");
        return;
      }
      getSocket(data.id);
    };
    const socketOnClose = () => {
      socketOpen = false;
    };
    socket?.on("message", socketOnMessage);
    socket?.on("error", socketOnError);
    socket?.on("close", socketOnClose);

    return () => {
      // @ts-expect-error - some bullshit
      socket?.off("message", socketOnMessage);
      socket?.off("error", socketOnError);
      socket?.off("close", socketOnClose);
      socket?.close();
    };
  };

  $effect(() => getSocket(data.id));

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
  // const autoScroll = new AutoScroll();

  // const handleScroll = (e: Event) => {
  //   if (!autoScroll.userHasScrolled) return;
  //   const target = e.target as HTMLElement;
  //   // if not in top 20px, return
  //   if (target?.scrollTop > 20) return;

  //   display?.fetchMore();
  // };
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
  <!-- <div
    class="z-0 h-full max-h-full min-h-full w-full max-w-full overflow-y-auto overflow-x-hidden pb-28 pt-[4.5rem]"
    bind:this={autoScroll.ref}
    onscroll={handleScroll}
  > -->
  <MessageDisplay
    id={data.id}
    {limit}
    bind:this={display}
    name={$personQuery?.data?.user.firstName ?? ""}
    isFetching={$personQuery?.isFetching}
  />
  <!-- </div> -->
  <!-- eslint-disable-next-line svelte/valid-compile -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class={cn(
      "bg-muted/30 align-center border-muted-foreground/30 absolute bottom-0 left-0 right-0 z-10 m-4 mb-0",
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
