<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import { createId } from "@paralleldrive/cuid2";
  import { mutators } from "@reintersect/backend/zero";
  import { getContentStatus, Tiptap } from "@reintersect/tiptap/svelte";
  import { Button, Dialog, ScrollArea } from "@reintersect/ui";
  import removeMarkdown from "remove-markdown";
  import { PersistedState, useDebounce } from "runed";
  import slugify from "slugify";
  import { onMount, tick } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { composerState, composerTeam } from "$lib/components/composer/composerState.svelte";
  import SelectedTeam from "$lib/components/composer/SelectedTeam.svelte";
  import TeamInput from "$lib/components/composer/TeamInput.svelte";
  import ActionTrigger from "$lib/components/dms/ActionTrigger.svelte";
  import { useZero } from "$lib/components/zero";
  import { convertToMarkdown } from "$lib/markdownConvert";
  import { posthog } from "$lib/posthog";
  import { dev, testIdProps } from "$lib/utils";

  let open = $state(false);
  const auth = useAuthContext();

  const handleInitTasks = async () => {
    await tick();
    await tick();
    await tick();

    if (composerState.resetOnNextOpen) {
      composerState.resetOnNextOpen = false;
      titleEditorRef?.clearContent();
      editorRef?.clearContent();
      selectedTeam.current = null;
      selectedTeamIsLegit = false;
    }

    await tick();

    if (composerTeam.team) {
      selectedTeam.current = composerTeam.team;
      composerTeam.team = null;
    }

    await tick();

    if (selectedTeam.current !== null && !titleEditorRef?.isContentEmpty()) {
      editorRef?.focusEditor();
      return;
    }

    if (selectedTeam.current !== null && titleEditorRef?.isContentEmpty()) {
      titleEditorRef?.focusEditor();
      return;
    }

    if (selectedTeam.current === null) {
      teamInputRef?.focus();
      return;
    }
  };

  const handleExitTasks = () => {
    titleContent = titleEditorRef?.getContent() ?? null;
    content = editorRef?.getContent() ?? null;

    if (!(titleEditorRef?.isContentEmpty() && editorRef?.isEmpty())) {
      composerState.hasUserFuckedWithComposer = true;
    } else {
      composerState.hasUserFuckedWithComposer = false;
    }
  };

  const handleOpenChange = (open: boolean) => {
    if (open) {
      handleInitTasks();
    } else {
      handleExitTasks();
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.altKey && (e.key === "N" || e.key === "n" || e.keyCode === 78)) {
      e.preventDefault();
      open = !open;
      posthog.capture("composer_opened", {
        properties: {
          using_shortcut: true,
          $set_once: { used_any_shortcut: true },
        },
      });
      handleOpenChange(open);
    }
  };

  const handleComposerStateChange = (newOpen: boolean) => {
    open = newOpen;
    handleOpenChange(open);
  };

  onMount(() => {
    composerState.subscribe(handleComposerStateChange);

    return () => composerState.unsubscribe(handleComposerStateChange);
  });

  let editorRef: Tiptap | null = $state(null);
  let titleEditorRef: ReturnType<typeof Tiptap> | null = $state(null);

  let titleContent = $state<JSONContent | null>(null);
  let content = $state<JSONContent | null>(null);

  const handleSubmitKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey && e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      handleSubmit();
      return;
    }
  };

  const handleContentKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      editorRef?.focusEditor();
    }
  };

  const selectedTeam = new PersistedState<string | null>(
    `drafts::${auth.orgId}::${auth.memberId}::composer::selectedTeam`,
    null,
  );
  let teamInputRef: ReturnType<typeof TeamInput> | null = $state(null);
  let selectedTeamRef: ReturnType<typeof SelectedTeam> | null = $state(null);
  const handleTeamSelect = (slug: string) => {
    selectedTeam.current = slug;
    titleEditorRef?.focusEditor();
  };

  const handleTeamRemove = () => {
    selectedTeam.current = null;
    selectedTeamIsLegit = false;
    tick().then(() => {
      teamInputRef?.focus();
    });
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

    if (selectedTeam.current === null) {
      return false;
    }

    if (!selectedTeamIsLegit) {
      return false;
    }

    return true;
  };

  const recalculateIsSubmittable = useDebounce(() => {
    isSubmittable = canSubmit();
  }, 50);

  let selectedTeamIsLegit = $state(false);
  const handleSelectedTeamIsLegit = () => {
    selectedTeamIsLegit = true;
    recalculateIsSubmittable();
  };

  const z = useZero();
  let isPending = $state(false);

  const handleSubmit = async () => {
    if (!canSubmit()) return; // No racing the debounce
    if (!(editorRef && titleEditorRef)) return;

    isPending = true;

    const trimmedTitle = titleEditorRef.getTrimmedContent();
    const trimmedContent = editorRef.getTrimmedContent();
    if (!(trimmedTitle && trimmedContent)) {
      isPending = false;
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
        teamSlug: selectedTeam.current!,
        id,
      }),
    );

    const result = await server.catch((error) => {
      isPending = false;
      return { type: "error" as const, error };
    });
    isPending = false;

    const teamSlug = selectedTeam.current;

    if (result.type === "error") {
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
    selectedTeamIsLegit = false;

    await goto(resolve(`/circles/${teamSlug}/conversation/${id}`));
  };
</script>

<svelte:window onkeydown={handleKeyDown} />

<Dialog.Root bind:open onOpenChange={handleOpenChange}>
  <Dialog.Content
    class="top-[50%] w-[70%] max-w-screen-xl overflow-x-hidden sm:rounded-xl lg:w-[64rem]"
  >
    {#key selectedTeam.current}
      {#if selectedTeam.current && selectedTeam.current !== null}
        <SelectedTeam
          slug={selectedTeam.current ?? ""}
          onRemove={handleTeamRemove}
          onSelectedTeamIsLegit={handleSelectedTeamIsLegit}
          bind:this={selectedTeamRef}
          onArrowDownToNext={() => titleEditorRef?.focusEditor()}
        />
      {:else}
        <TeamInput
          bind:this={teamInputRef}
          onSelect={handleTeamSelect}
          onArrowDownToNext={() => titleEditorRef?.focusEditor()}
        />
      {/if}
    {/key}

    <!-- eslint-disable-next-line svelte/valid-compile, svelte/valid-compile -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="mb-4 mr-4 flex w-full max-w-full flex-col overflow-x-hidden"
      onkeydown={handleSubmitKeyDown}
    >
      <Tiptap
        {...testIdProps("titleEditor")}
        class="mb-4 text-3xl font-semibold"
        placeholder="What is this conversation about?"
        onContentChange={recalculateIsSubmittable}
        json={titleContent}
        bind:this={titleEditorRef}
        type="title"
        saveKey={`${auth.orgId}::${auth.memberId}::composer::title`}
        disableDefaultExtensions
        onEscapeStart={() => {
          teamInputRef?.focus();
          selectedTeamRef?.focus();
        }}
        onEscapeEnd={() => {
          editorRef?.focusEditor("start");
        }}
      />

      <ScrollArea.Root class="max-h-[60vh] w-full" type="always">
        <div class="contents" onkeydown={handleContentKeyDown}>
          <Tiptap
            {...testIdProps("contentEditor")}
            onContentChange={recalculateIsSubmittable}
            json={content}
            bind:this={editorRef}
            ignoreCmdEnter
            type="posts"
            saveKey={`${auth.orgId}::${auth.memberId}::composer::content`}
            disableBubbleMenu
            class="w-full min-w-0 flex-1 pr-2 [flex-basis:max-content]"
            onEscapeStart={() => {
              titleEditorRef?.focusEditor("end");
            }}
          />
        </div>
      </ScrollArea.Root>
    </div>
    <div class="flex w-full flex-row items-center gap-2 justify-between">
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
      <Button disabled={!isSubmittable || isPending} onclick={handleSubmit}>
        Start Conversation <span class="text-xs text-muted-foreground">⌘+Enter</span>
      </Button>
    </div>
  </Dialog.Content>
</Dialog.Root>
