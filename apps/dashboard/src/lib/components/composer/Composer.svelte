<script lang="ts">
  import type { MutatorResultDetails } from "@reintersect/database/zero";
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import Send from "@lucide/svelte/icons/send";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import X from "@lucide/svelte/icons/x";
  import { createId } from "@paralleldrive/cuid2";
  import { createUlid } from "@reintersect/database/ulid";
  import {
    contentToPlainText,
    createTiptap,
    getDocStatus,
    Tiptap,
    trimJsonContent,
  } from "@reintersect/tiptap/svelte";
  import { Button, Dialog, IsPhone, Popover, ScrollArea } from "@reintersect/ui";
  import { EmojiPicker } from "@reintersect/ui/emojiPicker";
  import { mutators, queries } from "@reintersect/zero";
  import { createHotkey, createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import removeMarkdown from "remove-markdown";
  import { PersistedState } from "runed";
  import slugify from "slugify";
  import { onMount, tick } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { composerState } from "$lib/components/composer/composerState.svelte";
  import SimilarConversations from "$lib/components/composer/SimilarConversations.svelte";
  import { createSimilarConversationsSearch } from "$lib/components/composer/similarConversationsSearch.svelte";
  import TeamSelector from "$lib/components/composer/TeamSelector.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useActiveCircle } from "$lib/stores/activeCircle.svelte";
  import { dev, testIdProps } from "$lib/utils";

  let open = $state(false);
  let hasOpenedComposer = $state(false);
  let lastHandledOpen = false;
  let ignoreNextComposerClose = false;
  const isPhone = new IsPhone();
  const auth = useAuthContext();
  const activeCircle = useActiveCircle();
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  const handleInitTasks = async () => {
    // waiting one tick for the dialog to be mounted
    await tick();

    if (composerState.resetOnNextOpen) {
      composerState.resetOnNextOpen = false;
      titleEditor.clear();
      contentEditor.clear();
      selectedCircleId.current = null;
    }

    const intentCircleId = composerState.takePendingCircleId();
    const composerIsBlank = titleEditor.isBlank && contentEditor.isBlank;
    if (intentCircleId && composerIsBlank && selectedCircleId.current !== intentCircleId) {
      selectedCircleId.current = intentCircleId;
    }

    if (selectedCircle && !titleEditor.isBlank) {
      contentEditor.focus();
      return;
    }

    if (selectedCircle && titleEditor.isBlank) {
      titleEditor.focus();
      return;
    }

    if (!selectedCircle) {
      teamSelectorRef?.focus();
      return;
    }
  };

  const handleExitTasks = () => {
    const interacted = !(titleEditor.isBlank && contentEditor.isBlank);

    if (interacted && !(ignoreNextComposerClose || isPending)) {
      analytics.capture("composer_abandoned", {
        circle_id: selectedCircle?.id,
      });
    }

    ignoreNextComposerClose = false;
  };

  const handleClosed = () => {
    if (!composerState.resetOnNextOpen) return;

    composerState.resetOnNextOpen = false;
    titleEditor.clear();
    contentEditor.clear();
    selectedCircleId.current = null;
    isPending = false;
  };

  const handleOpenTransition = (nextOpen: boolean) => {
    if (lastHandledOpen === nextOpen) return;

    lastHandledOpen = nextOpen;
    if (nextOpen) {
      isPending = false;
      hasOpenedComposer = true;
      void handleInitTasks();
    } else {
      handleExitTasks();
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    open = nextOpen;
    if (composerState.open !== nextOpen) {
      composerState.open = nextOpen;
    }
    handleOpenTransition(nextOpen);
  };

  createHotkey("Alt+N", () => {
    const nextOpen = !open;
    if (nextOpen) {
      composerState.openFrom({
        circleId: activeCircle.circleId ?? undefined,
        entrypoint: "keyboard_shortcut",
      });
    } else {
      composerState.open = false;
    }
  });

  const handleComposerStateChange = (newOpen: boolean) => {
    open = newOpen;
    handleOpenTransition(newOpen);
  };

  let keyboardInset = $state(0);

  const updateKeyboardInset = () => {
    if (!visualViewport) {
      keyboardInset = 0;
      return;
    }

    const { height, offsetTop } = visualViewport;
    keyboardInset = Math.max(0, innerHeight - height - offsetTop);
  };

  onMount(() => {
    composerState.subscribe(handleComposerStateChange);
    updateKeyboardInset();

    const keyboardInsetListeners = new AbortController();
    visualViewport?.addEventListener("resize", updateKeyboardInset, {
      signal: keyboardInsetListeners.signal,
    });
    visualViewport?.addEventListener("scroll", updateKeyboardInset, {
      signal: keyboardInsetListeners.signal,
    });

    return () => {
      composerState.unsubscribe(handleComposerStateChange);
      keyboardInsetListeners.abort();
    };
  });

  let emojiPickerOpen = $state(false);

  const titleEditor = createTiptap({
    type: "title",
    placeholder: "What is this conversation about?",
    disableDefaultExtensions: true,
    saveKey: () => `${auth.orgId}::${auth.memberId}::composer::title`,
    onIgnoredEnter: () => contentEditor.focus(),
    onEscapeStart: () => teamSelectorRef?.focus(),
    onEscapeEnd: () => contentEditor.focus("start"),
  });
  const contentEditor = createTiptap({
    type: "posts",
    placeholder: "/ for commands",
    saveKey: () => `${auth.orgId}::${auth.memberId}::composer::content`,
    scrollMargin: () => (isPhone.current ? keyboardInset + 120 : undefined),
    scrollThreshold: () => (isPhone.current ? keyboardInset + 120 : undefined),
    onEscapeStart: () => titleEditor.focus("end"),
  });

  const selectedCircleId = new PersistedState<string | null>(
    `drafts::${auth.orgId}::${auth.memberId}::composer::selectedCircleId`,
    null,
  );
  const selectedCircle = $derived(
    circlesQuery.current?.find(({ team }) => team?.id === selectedCircleId.current)?.team,
  );

  let teamSelectorRef: ReturnType<typeof TeamSelector> | null = $state(null);
  const handleCircleSelect = (circleId: string) => {
    selectedCircleId.current = circleId;
    if (!isPhone.current) {
      titleEditor.focus();
    }
  };

  // Do not search restored drafts until the desktop composer has been visible.
  const similarConversations = createSimilarConversationsSearch({
    title: titleEditor,
    content: contentEditor,
    teamId: () => selectedCircle?.id,
    enabled: () => hasOpenedComposer && !isPhone.current,
    auth,
  });

  const titleHasContent = titleEditor.derived((editor) => !getDocStatus(editor.state.doc).isEmpty);
  const contentReady = contentEditor.derived((editor) => getDocStatus(editor.state.doc).ready);
  const isSubmittable = $derived(
    titleHasContent.current && contentReady.current && Boolean(selectedCircle),
  );

  const canSubmit = () =>
    !getDocStatus(titleEditor.editor.state.doc).isEmpty &&
    getDocStatus(contentEditor.editor.state.doc).ready &&
    Boolean(selectedCircle);

  const z = useZero();
  let isPending = $state(false);

  const reportCreateFailure = (circleId: string | undefined, error: unknown) => {
    analytics.capture("post_create_failed", {
      circle_id: circleId,
    });

    if (dev) console.error(error);
    toast.error("Something went wrong while creating the conversation.", {
      description: "Please try again.",
    });
  };

  const handleSubmit = async () => {
    if (isPending) return;
    if (!canSubmit()) return;
    const teamSlug = selectedCircle?.slug;
    if (!teamSlug) return;
    const circleId = selectedCircle?.id;

    isPending = true;
    ignoreNextComposerClose = true;

    const trimmedTitle = trimJsonContent(titleEditor.getJSON());
    const trimmedContent = trimJsonContent(contentEditor.getJSON());
    if (!(trimmedTitle.content?.length && trimmedContent.content?.length)) {
      isPending = false;
      ignoreNextComposerClose = false;
      return;
    }

    const postTitle = slugify(removeMarkdown(contentToPlainText(trimmedTitle, "title")), {
      lower: true,
      strict: true,
      trim: true,
    });
    const id = `${postTitle}-${createId().slice(0, 8)}`;
    const similarConversationsSearchOutcome = similarConversations.outcome;
    const createdAt = Date.now();

    const { client, server } = z.mutate(
      mutators.post.create({
        title: trimmedTitle,
        content: trimmedContent,
        teamSlug,
        id,
        createdAt,
        eventId: createUlid(createdAt),
      }),
    );

    let hasReportedFailure = false;
    const reportOnce = (error: unknown) => {
      if (hasReportedFailure) return;

      hasReportedFailure = true;
      reportCreateFailure(circleId, error);
    };

    const serverOutcome = server.catch(
      (error: unknown) => ({ type: "error", error }) as MutatorResultDetails,
    );

    const clientOutcome = await client.catch(
      (error: unknown) => ({ type: "error", error }) as MutatorResultDetails,
    );

    if (clientOutcome.type === "error") {
      isPending = false;
      reportOnce(clientOutcome.error);
      ignoreNextComposerClose = false;
      void serverOutcome.then((outcome) => {
        if (outcome.type === "error") reportOnce(outcome.error);
      });
      return;
    }

    void serverOutcome.then((outcome) => {
      if (outcome.type === "error") {
        reportOnce(outcome.error);
        return;
      }

      analytics.capture("similar_conversations_search_outcome", {
        circle_id: circleId,
        outcome: similarConversationsSearchOutcome.outcome,
        post_id: id,
        result_count: similarConversationsSearchOutcome.resultCount,
      });
    });

    composerState.resetOnNextOpen = true;
    composerState.open = false;

    await goto(resolve(`/circles/${teamSlug}/conversation/${id}`));
  };

  const handleAttachFile = () => {
    contentEditor.editor.commands.attachFile();
  };

  const handleSimilarConversationOpen = (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;

    ignoreNextComposerClose = true;
    composerState.open = false;
  };

  const handleEmojiSelect = ({ skins: [{ native }] }: Emoji) => {
    contentEditor.editor.chain().focus().insertContent(native).run();
    emojiPickerOpen = false;
  };

  const submitHotkey = createHotkeyAttachment("Mod+Enter", handleSubmit);
</script>

{#if isPhone.current}
  <Dialog.Root bind:open onOpenChange={handleOpenChange}>
    <Dialog.Content
      hideClose
      onClosed={handleClosed}
      class="left-0 top-0 flex h-[100dvh] max-h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col overflow-hidden rounded-none border-0 p-0 data-[state=closed]:animate-none data-[state=open]:animate-none data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100 data-[state=closed]:slide-out-to-bottom-0 data-[state=open]:slide-in-from-bottom-0"
    >
      <div
        class="pointer-events-none absolute left-0 right-4 top-0 z-20 h-[calc(env(safe-area-inset-top)+5.5rem)] bg-gradient-to-b from-background/80 via-background/35 to-background/0 backdrop-blur-[2px] [-webkit-mask-image:linear-gradient(to_bottom,black_0%,black_62%,transparent_100%)] [mask-image:linear-gradient(to_bottom,black_0%,black_62%,transparent_100%)]"
      >
        <Dialog.Title class="sr-only">New conversation</Dialog.Title>
        <div
          class="pointer-events-auto relative flex min-w-0 items-center justify-between gap-2 px-4 pt-[calc(env(safe-area-inset-top)+1rem)]"
        >
          <Dialog.Close
            class="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-input bg-background text-muted-foreground transition-colors [-webkit-tap-highlight-color:transparent] hover:bg-accent hover:text-foreground active:bg-muted"
            aria-label="Close composer"
          >
            <X class="size-5" />
          </Dialog.Close>
          <div class="absolute left-1/2 max-w-[calc(100vw-8rem)] -translate-x-1/2">
            {@render teamSelector(true)}
          </div>
          {@render submitButton(true)}
        </div>
      </div>
      <div
        class="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+5rem)]"
        style={`padding-bottom: calc(env(safe-area-inset-bottom) + 1.5rem + ${keyboardInset}px);`}
      >
        {@render composerContent(true)}
      </div>
    </Dialog.Content>
  </Dialog.Root>
{:else}
  <Dialog.Root bind:open onOpenChange={handleOpenChange}>
    <Dialog.Content
      hideClose
      onClosed={handleClosed}
      class="top-[50%] max-h-[calc(100dvh-2rem)] w-[min(calc(100vw-2rem),48rem)] max-w-none overflow-visible p-3 sm:rounded-xl"
    >
      <Dialog.Close
        class="absolute right-3 top-3 inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Close composer"
      >
        <X class="size-4" />
      </Dialog.Close>
      <div class="grid max-h-[calc(100dvh-3.5rem)] min-h-0 gap-2 overflow-y-auto">
        {@render composerContent(false)}
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet composerContent(mobile: boolean)}
  {#if !mobile}
    <div class="w-fit max-w-full justify-self-start">
      {@render teamSelector(false)}
    </div>
  {/if}

  <!-- eslint-disable-next-line svelte/valid-compile, svelte/valid-compile -->
  <div
    class="flex w-full min-w-0 flex-col overflow-x-hidden"
    class:mb-4={mobile}
    class:mb-2={!mobile}
    {@attach submitHotkey}
  >
    <div>
      <Tiptap
        {...testIdProps("titleEditor")}
        controller={titleEditor}
        class={mobile ? "mb-3 pl-3 text-xl font-semibold" : "mb-4 pl-2 text-xl font-semibold"}
        fuckYourPadding
      />
    </div>

    {#if mobile}
      <Tiptap
        {...testIdProps("contentEditor")}
        controller={contentEditor}
        class="w-full min-w-0 flex-1 pl-3 pr-5 [flex-basis:max-content]"
        fuckYourPadding
      />
    {:else}
      <ScrollArea.Root class="max-h-[60vh] w-full" type="always">
        <div class="contents">
          <div>
            <Tiptap
              {...testIdProps("contentEditor")}
              controller={contentEditor}
              class="w-full min-w-0 flex-1 pl-2 pr-5 [flex-basis:max-content]"
              fuckYourPadding
            />
          </div>
        </div>
      </ScrollArea.Root>
    {/if}
  </div>
  {#if !mobile}
    <SimilarConversations
      hits={similarConversations.hits}
      refreshFailed={similarConversations.refreshFailed}
      teamId={selectedCircle?.id}
      onOpenConversation={handleSimilarConversationOpen}
    />
    <div class="flex w-full flex-row items-center justify-between gap-2">
      <div class="flex items-center gap-1">
        <button
          type="button"
          class="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Attach file"
          onclick={handleAttachFile}
        >
          <Paperclip class="size-4" />
        </button>
        <Popover.Root bind:open={emojiPickerOpen}>
          <Popover.Trigger>
            {#snippet child({ props })}
              <button
                type="button"
                {...props}
                class="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Insert emoji"
              >
                <SmilePlus class="size-4" />
              </button>
            {/snippet}
          </Popover.Trigger>
          <Popover.Content
            class="w-fit p-0"
            onOpenAutoFocus={(e) => {
              e.preventDefault();
            }}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
            }}
          >
            <EmojiPicker onSelect={handleEmojiSelect} />
          </Popover.Content>
        </Popover.Root>
      </div>
      {@render submitButton(false)}
    </div>
  {/if}
{/snippet}

{#snippet teamSelector(compact: boolean)}
  <TeamSelector
    circles={circlesQuery.current ?? []}
    selectedCircleId={selectedCircleId.current}
    {compact}
    bind:this={teamSelectorRef}
    onSelect={handleCircleSelect}
  />
{/snippet}

{#snippet submitButton(mobile: boolean)}
  <Button
    class={mobile
      ? "size-10 shrink-0 rounded-full bg-brand-600 p-0 text-white hover:bg-brand-700"
      : "bg-brand-600 text-white hover:bg-brand-700"}
    disabled={!isSubmittable || isPending}
    onclick={handleSubmit}
    aria-label={mobile ? "Post" : undefined}
  >
    {#if mobile}
      {#if isPending}
        <LoaderCircle class="size-5 animate-spin" />
      {:else}
        <Send class="size-5" />
      {/if}
    {:else}
      {#if isPending}
        <LoaderCircle class="size-4 animate-spin" />
      {/if}
      Post
    {/if}
  </Button>
{/snippet}
