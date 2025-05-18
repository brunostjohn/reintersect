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
  import { MessageDisplay } from "$lib/components/dms";
  import { dev } from "$app/environment";

  const { data }: PageProps = $props();

  let editorFocused = $state(false);

  const personQuery = eden.people(reactiveQueryArgs(() => ({ id: data.id }))).get.createQuery();

  const handleSendMessage = () => {
    if (!readyToSend) return;

    socket?.send({ type: "message", content: editor?.getContent() });
    editor?.clearContent();
  };
  let content = $state<JSONContent | null>(null);
  const readyToSend = $derived(content !== null && "content" in (content?.content?.[0] ?? {}));

  let editor: ReturnType<typeof Tiptap> | null = $state(null);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && readyToSend) {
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
                  messages: [...firstPage.messages, newMessage],
                  nextCursor: newMessage.id,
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
  <MessageDisplay id={data.id} {limit} bind:this={display} />
  <!-- </div> -->
  <!-- eslint-disable-next-line svelte/valid-compile -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class={cn(
      "bg-muted/30 align-center border-muted-foreground/30 absolute bottom-0 left-0 right-0 z-10 m-4 mb-0",
      "flex items-center justify-center rounded-t-lg border-l border-r border-t p-3 backdrop-blur-2xl backdrop-brightness-75 backdrop-saturate-150 transition-all",
      {
        "border-muted-foreground/55": editorFocused,
      }
    )}
    onkeydown={handleKeyDown}
    onkeypress={onKeyPress}
    onkeyup={onKeyUp}
  >
    <Tiptap
      placeholder="Type a message"
      disableDefaultExtensions
      fuckYourPadding
      placeholderOnlyFirstLine
      ignoreEnter
      onFocusChange={(focus) => (editorFocused = focus)}
      onContentChange={(newContent) => (content = newContent)}
      class="pb-8"
      bind:this={editor}
    />
    <div class="mt-auto flex items-center gap-2">
      <Tooltip.Root>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <button
              class={cn(
                "rounded-full bg-blue-500 p-2 transition-all hover:bg-blue-400 ",
                !readyToSend && "pointer-events-none opacity-50"
              )}
              onclick={handleSendMessage}
              {...props}
            >
              <SendHorizonal class="size-5" />
            </button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content>
          <p>Send message</p>
        </Tooltip.Content>
      </Tooltip.Root>
    </div>
  </div>
</div>
