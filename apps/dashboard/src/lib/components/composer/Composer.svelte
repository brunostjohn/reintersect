<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import Send from "@lucide/svelte/icons/send";
  import X from "@lucide/svelte/icons/x";
  import { createId } from "@paralleldrive/cuid2";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { getContentStatus, Tiptap, type TiptapHandle } from "@reintersect/tiptap/svelte";
  import { Button, Dialog, Drawer, IsPhone, ScrollArea } from "@reintersect/ui";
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
  import ActionTrigger from "$lib/components/dms/ActionTrigger.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { convertToMarkdown } from "$lib/markdownConvert";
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

  onMount(() => {
    composerState.subscribe(handleComposerStateChange);

    return () => composerState.unsubscribe(handleComposerStateChange);
  });

  let editorRef: TiptapHandle | null = $state(null);
  let titleEditorRef: TiptapHandle | null = $state(null);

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
      removeMarkdown(convertToMarkdown(trimmedTitle as JSONContent, "title")),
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

  const submitHotkey = createHotkeyAttachment("Mod+Enter", handleSubmit);
</script>

{#if isPhone.current}
  <Drawer.Root bind:open fixed repositionInputs={false} onOpenChange={handleOpenChange}>
    <Drawer.Content hideHandle class="max-h-[92dvh] overflow-hidden rounded-t-[2.25rem] border-0">
      <Drawer.Header class="px-4 pb-2 pt-4 text-left">
        <Drawer.Title class="sr-only">New conversation</Drawer.Title>
        <div class="relative flex min-w-0 items-center justify-between gap-2">
          <Drawer.Close
            class="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-input bg-background text-muted-foreground transition-colors [-webkit-tap-highlight-color:transparent] hover:bg-accent hover:text-foreground active:bg-muted"
            aria-label="Close composer"
          >
            <X class="size-5" />
          </Drawer.Close>
          <div class="absolute left-1/2 max-w-[56%] -translate-x-1/2">
            {@render teamSelector(true)}
          </div>
          {@render submitButton(true)}
        </div>
      </Drawer.Header>
      <div class="min-w-0 overflow-y-auto overflow-x-hidden pb-6">
        {@render composerContent(true)}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open onOpenChange={handleOpenChange}>
    <Dialog.Content class="top-[50%] w-[70%] max-w-screen-xl sm:rounded-xl lg:w-[64rem]">
      {@render composerContent(false)}
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet composerContent(mobile: boolean)}
  {#if !mobile}
    {@render teamSelector(false)}
  {/if}

  <!-- eslint-disable-next-line svelte/valid-compile, svelte/valid-compile -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="mb-4 flex w-full min-w-0 flex-col overflow-x-hidden" {@attach submitHotkey}>
    <div>
      <Tiptap
        {...testIdProps("titleEditor")}
        class={mobile ? "mb-3 text-xl font-semibold" : "mb-4 text-3xl font-semibold"}
        placeholder="What is this conversation about?"
        onContentChange={recalculateIsSubmittable}
        json={titleContent}
        bind:this={titleEditorRef}
        type="title"
        saveKey={`${auth.orgId}::${auth.memberId}::composer::title`}
        disableDefaultExtensions
        onEscapeStart={() => {
          teamSelectorRef?.focus();
        }}
        onEscapeEnd={() => {
          editorRef?.focusEditor("start");
        }}
      />
    </div>

    <ScrollArea.Root class={mobile ? "max-h-[80vh] w-full" : "max-h-[60vh] w-full"} type="always">
      <div class="contents">
        <div>
          <Tiptap
            {...testIdProps("contentEditor")}
            onContentChange={recalculateIsSubmittable}
            json={content}
            bind:this={editorRef}
            ignoreCmdEnter
            type="posts"
            saveKey={`${auth.orgId}::${auth.memberId}::composer::content`}
            class="w-full min-w-0 flex-1 [flex-basis:max-content]"
            onEscapeStart={() => {
              titleEditorRef?.focusEditor("end");
            }}
          />
        </div>
      </div>
    </ScrollArea.Root>
  </div>
  {#if !mobile}
    <div class="flex w-full flex-row items-center justify-between gap-2">
      <ActionTrigger
        {editorRef}
        action={(editor) => editor.commands.attachFile()}
        command={false}
        option
        key="A"
        icon={Paperclip}
        label="Attach"
      >
        Attach
      </ActionTrigger>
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
    aria-label={mobile ? "Start conversation" : undefined}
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
      Start Conversation <span class="text-xs text-white/70">⌘+Enter</span>
    {/if}
  </Button>
{/snippet}
