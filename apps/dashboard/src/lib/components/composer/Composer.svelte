<script lang="ts">
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import type { JSONContent } from "@tiptap/core";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import Send from "@lucide/svelte/icons/send";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import X from "@lucide/svelte/icons/x";
  import { createId } from "@paralleldrive/cuid2";
  import {
    contentToPlainText,
    getContentStatus,
    Tiptap,
    type TiptapHandle,
  } from "@reintersect/tiptap/svelte";
  import { Button, Dialog, IsPhone, Popover, ScrollArea } from "@reintersect/ui";
  import { EmojiPicker } from "@reintersect/ui/emojiPicker";
  import { mutators, queries } from "@reintersect/zero";
  import { createHotkey, createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import removeMarkdown from "remove-markdown";
  import { PersistedState, useDebounce } from "runed";
  import slugify from "slugify";
  import { onMount, tick } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { composerState, composerTeam } from "$lib/components/composer/composerState.svelte";
  import TeamSelector from "$lib/components/composer/TeamSelector.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { dev, testIdProps } from "$lib/utils";

  let open = $state(false);
  let lastHandledOpen = false;
  let ignoreNextComposerClose = false;
  const isPhone = new IsPhone();
  const auth = useAuthContext();
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  const handleInitTasks = async () => {
    // waiting one tick for the dialog to be mounted
    await tick();

    if (!(titleEditorRef && editorRef)) return;

    await Promise.all([titleEditorRef.waitUntilReady(), editorRef.waitUntilReady()]);

    if (composerState.resetOnNextOpen) {
      composerState.resetOnNextOpen = false;
      titleEditorRef?.clearContent();
      editorRef?.clearContent();
      selectedTeam.current = null;
    }

    if (composerTeam.team) {
      selectedTeam.current = composerTeam.team;
      composerTeam.team = null;
    }

    if (selectedCircle && !titleEditorRef?.isContentEmpty()) {
      editorRef?.focusEditor();
      return;
    }

    if (selectedCircle && titleEditorRef?.isContentEmpty()) {
      titleEditorRef?.focusEditor();
      return;
    }

    if (!selectedCircle) {
      teamSelectorRef?.focus();
      return;
    }
  };

  const handleExitTasks = () => {
    titleContent = titleEditorRef?.getContent() ?? null;
    content = editorRef?.getContent() ?? null;

    const titleEmpty = titleEditorRef?.isContentEmpty() ?? true;
    const bodyEmpty = editorRef?.isEmpty() ?? true;
    const interacted = !(titleEmpty && bodyEmpty);
    composerState.hasUserFuckedWithComposer = interacted;

    if (interacted && !(ignoreNextComposerClose || isPending)) {
      analytics.capture("composer_abandoned", {
        circle_id: selectedCircle?.id,
      });
    }

    ignoreNextComposerClose = false;
  };

  const handleOpenTransition = (nextOpen: boolean) => {
    if (lastHandledOpen === nextOpen) return;

    lastHandledOpen = nextOpen;
    if (nextOpen) {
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
        circleId: selectedCircle?.id,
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

  let editorRef: TiptapHandle | null = $state(null);
  let titleEditorRef: TiptapHandle | null = $state(null);
  let emojiPickerOpen = $state(false);

  let titleContent = $state<JSONContent | null>(null);
  let content = $state<JSONContent | null>(null);

  const selectedTeam = new PersistedState<string | null>(
    `drafts::${auth.orgId}::${auth.memberId}::composer::selectedTeamId`,
    null,
  );
  const selectedCircle = $derived(
    circlesQuery.current?.find(({ team }) => team?.id === selectedTeam.current)?.team,
  );
  let teamSelectorRef: ReturnType<typeof TeamSelector> | null = $state(null);
  const handleTeamSelect = (teamId: string) => {
    selectedTeam.current = teamId;
    recalculateIsSubmittable();
    if (!isPhone.current) {
      titleEditorRef?.focusEditor();
    }
  };

  let isSubmittable = $state(false);

  const canSubmit = () => {
    if (titleEditorRef?.isContentEmpty()) {
      return false;
    }

    if (editorRef?.isContentEmpty()) {
      return false;
    }

    const { ready } = getContentStatus(editorRef?.getContent() as JSONContent);
    if (!ready) {
      return false;
    }

    if (!selectedCircle) {
      return false;
    }

    return true;
  };

  const recalculateIsSubmittable = useDebounce(() => {
    isSubmittable = canSubmit();
  }, 50);

  const z = useZero();
  let isPending = $state(false);

  const handleSubmit = async () => {
    if (isPending) return;
    if (!canSubmit()) return; // No racing the debounce
    if (!(editorRef && titleEditorRef)) return;
    const teamSlug = selectedCircle?.slug;
    if (!teamSlug) return;

    isPending = true;
    ignoreNextComposerClose = true;

    const trimmedTitle = titleEditorRef.getTrimmedContent();
    const trimmedContent = editorRef.getTrimmedContent();
    if (!(trimmedTitle && trimmedContent)) {
      isPending = false;
      ignoreNextComposerClose = false;
      return;
    }

    const postTitle = slugify(
      removeMarkdown(contentToPlainText(trimmedTitle as JSONContent, "title")),
      {
        lower: true,
        strict: true,
        trim: true,
      },
    );
    const id = `${postTitle}-${createId().slice(0, 8)}`;

    const { server } = z.mutate(
      mutators.post.create({
        title: trimmedTitle,
        content: trimmedContent,
        teamSlug,
        id,
      }),
    );

    const result = await server.catch((error) => {
      isPending = false;
      return { type: "error" as const, error };
    });
    isPending = false;

    if (result.type === "error") {
      analytics.capture("post_create_failed", {
        circle_id: selectedCircle?.id,
      });

      if (dev) console.error(result.error);
      toast.error("Something went wrong while creating the conversation.", {
        description: "Please try again.",
      });
      await goto(resolve(`/circles/${teamSlug}`));
      return;
    }

    composerState.open = false;
    composerState.hasUserFuckedWithComposer = false;
    composerState.resetOnNextOpen = true;

    titleEditorRef.clearContent();
    editorRef.clearContent();
    selectedTeam.current = null;

    await goto(resolve(`/circles/${teamSlug}/conversation/${id}`));
  };

  const handleAttachFile = () => {
    editorRef?.get()?.commands.attachFile();
  };

  const handleEmojiSelect = ({ skins: [{ native }] }: Emoji) => {
    const editor = editorRef?.get();
    if (!editor) return;

    editor.chain().focus().insertContent(native).run();
    emojiPickerOpen = false;
    recalculateIsSubmittable();
  };

  const submitHotkey = createHotkeyAttachment("Mod+Enter", handleSubmit);
</script>

{#if isPhone.current}
  <Dialog.Root bind:open onOpenChange={handleOpenChange}>
    <Dialog.Content
      hideClose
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
      class="top-[50%] w-[min(calc(100vw-2rem),48rem)] max-w-none gap-2 p-3 sm:rounded-xl"
    >
      <Dialog.Close
        class="absolute right-3 top-3 inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Close composer"
      >
        <X class="size-4" />
      </Dialog.Close>
      {@render composerContent(false)}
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
  <div class="mb-4 flex w-full min-w-0 flex-col overflow-x-hidden" {@attach submitHotkey}>
    <div>
      <Tiptap
        {...testIdProps("titleEditor")}
        class={mobile ? "mb-3 pl-3 text-xl font-semibold" : "mb-4 pl-2 text-xl font-semibold"}
        placeholder="What is this conversation about?"
        onContentChange={recalculateIsSubmittable}
        json={titleContent}
        bind:this={titleEditorRef}
        type="title"
        saveKey={`${auth.orgId}::${auth.memberId}::composer::title`}
        disableDefaultExtensions
        fuckYourPadding
        onIgnoredEnter={() => {
          editorRef?.focusEditor();
        }}
        onEscapeStart={() => {
          teamSelectorRef?.focus();
        }}
        onEscapeEnd={() => {
          editorRef?.focusEditor("start");
        }}
      />
    </div>

    {#if mobile}
      <Tiptap
        {...testIdProps("contentEditor")}
        onContentChange={recalculateIsSubmittable}
        json={content}
        bind:this={editorRef}
        ignoreCmdEnter
        type="posts"
        placeholder="/ for commands"
        saveKey={`${auth.orgId}::${auth.memberId}::composer::content`}
        class="w-full min-w-0 flex-1 pl-3 pr-5 [flex-basis:max-content]"
        scrollMargin={keyboardInset + 120}
        scrollThreshold={keyboardInset + 120}
        fuckYourPadding
        onEscapeStart={() => {
          titleEditorRef?.focusEditor("end");
        }}
      />
    {:else}
      <ScrollArea.Root class="max-h-[60vh] w-full" type="always">
        <div class="contents">
          <div>
            <Tiptap
              {...testIdProps("contentEditor")}
              onContentChange={recalculateIsSubmittable}
              json={content}
              bind:this={editorRef}
              ignoreCmdEnter
              type="posts"
              placeholder="/ for commands"
              saveKey={`${auth.orgId}::${auth.memberId}::composer::content`}
              class="w-full min-w-0 flex-1 pl-2 pr-5 [flex-basis:max-content]"
              fuckYourPadding
              onEscapeStart={() => {
                titleEditorRef?.focusEditor("end");
              }}
            />
          </div>
        </div>
      </ScrollArea.Root>
    {/if}
  </div>
  {#if !mobile}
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
            class="w-fit p-0 data-[state=closed]:hidden"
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
    selectedCircleId={selectedTeam.current}
    {compact}
    bind:this={teamSelectorRef}
    onSelect={handleTeamSelect}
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
