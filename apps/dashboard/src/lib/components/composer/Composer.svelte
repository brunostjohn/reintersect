<script lang="ts">
  import { Button, Dialog } from "@reintersect/ui";
  import { onMount, tick } from "svelte";
  import type { JSONContent } from "@tiptap/core";
  import { composerState, composerTeam } from "./composerState.svelte";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import TeamInput from "./TeamInput.svelte";
  import SelectedTeam from "./SelectedTeam.svelte";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { createPostMutation } from "../teams/newPostMutation.svelte";
  import { useDebounce } from "runed";
  import { posthog } from "$lib/posthog";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { goto } from "$app/navigation";

  const open = useQueryState("composer", parseAsBoolean.withDefault(false));

  const handleInitTasks = async () => {
    await tick();
    await tick();
    await tick();

    if (composerTeam.team) {
      selectedTeam = composerTeam.team;
      composerTeam.team = null;
    }

    if (selectedTeam !== null && !titleEditorRef?.isContentEmpty()) {
      editorRef?.focusEditor();
      return;
    }

    if (selectedTeam !== null && titleEditorRef?.isContentEmpty()) {
      selectedTeamRef?.blur();
      titleEditorRef?.focusEditor();
      return;
    }

    if (selectedTeam === null) {
      teamInputRef?.focus();
      return;
    }
  };

  const handleExitTasks = () => {
    titleContent = titleEditorRef?.getContent() ?? null;
    content = editorRef?.getContent() ?? null;

    if (!titleEditorRef?.isContentEmpty() || !editorRef?.isEmpty()) {
      composerState.hasUserFuckedWithComposer = true;
    } else {
      composerState.hasUserFuckedWithComposer = false;
    }
  };

  const handleOpenChange = (open: boolean) => {
    if (open) handleInitTasks();
    else handleExitTasks();
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.altKey && (e.key === "N" || e.key === "n" || e.keyCode === 78)) {
      e.preventDefault();
      open.current = !open.current;
      posthog.capture("composer_opened", {
        properties: {
          using_shortcut: true,
          $set_once: { used_any_shortcut: true },
        },
      });
      handleOpenChange(open.current);
    }
  };

  const handleComposerStateChange = (newOpen: boolean) => {
    open.current = newOpen;
    handleOpenChange(newOpen);
  };

  onMount(() => {
    composerState.subscribe(handleComposerStateChange);

    return () => composerState.unsubscribe(handleComposerStateChange);
  });

  let editorRef: Tiptap | null = $state(null);
  let titleEditorRef: ReturnType<typeof Tiptap> | null = $state(null);

  let titleContent = $state<JSONContent | null>(null);
  let content = $state<JSONContent | null>(null);

  const handleTitleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      editorRef?.focusEditor();
    }

    if ((e.key === "ArrowLeft" && titleEditorRef?.isEmpty()) || e.key === "ArrowUp") {
      e.preventDefault();

      if (teamInputRef) {
        teamInputRef.focus();
      }

      if (selectedTeamRef) {
        selectedTeamRef.focus();
      }
    }
  };

  const handleSubmitKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey && e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    }
  };

  let selectedTeam = $state<string | null>(null);
  let teamInputRef: ReturnType<typeof TeamInput> | null = $state(null);
  let selectedTeamRef: ReturnType<typeof SelectedTeam> | null = $state(null);
  const handleTeamSelect = (slug: string) => {
    selectedTeam = slug;
    titleEditorRef?.focusEditor();
  };

  const handleTeamRemove = () => {
    selectedTeam = null;
    selectedTeamIsLegit = false;
    tick().then(() => {
      teamInputRef?.focus();
    });
  };

  let isSubmittable = $state(false);

  const canSubmit = () => {
    return (
      !titleEditorRef?.isContentEmpty() &&
      !editorRef?.isContentEmpty() &&
      selectedTeam !== null &&
      selectedTeamIsLegit
    );
  };
  const recalculateIsSubmittable = useDebounce(() => {
    isSubmittable = canSubmit();
  }, 50);

  let selectedTeamIsLegit = $state(false);
  const handleSelectedTeamIsLegit = () => {
    selectedTeamIsLegit = true;
    recalculateIsSubmittable();
  };

  const handleSubmit = async () => {
    if (!canSubmit()) return; // No racing the debounce

    await $postMutation.mutateAsync({
      title: titleEditorRef?.getTrimmedContent()!,
      content: editorRef?.getTrimmedContent()!,
    });
  };

  const queryClient = useQueryClient();
  const postMutation = createPostMutation(queryClient, () => ({
    teamSlug: selectedTeam!,
    onPosted: (postId: string) => {
      // Capture team slug before resetting
      const teamSlug = selectedTeam;

      titleEditorRef?.clearContent();
      editorRef?.clearContent();
      selectedTeam = null;
      composerState.open = false;
      composerState.hasUserFuckedWithComposer = false;
      selectedTeamIsLegit = false;

      // Navigate to the new post
      goto(`/circles/${teamSlug}/conversation/${postId}`);
    },
  }));
</script>

<svelte:window onkeydown={handleKeyDown} />

<Dialog.Root bind:open={open.current} onOpenChange={handleOpenChange}>
  <Dialog.Content class="top-[50%] w-[70%] max-w-screen-xl sm:rounded-xl lg:w-[64rem]">
    {#if selectedTeam}
      <SelectedTeam
        slug={selectedTeam}
        onRemove={handleTeamRemove}
        onSelectedTeamIsLegit={handleSelectedTeamIsLegit}
        bind:this={selectedTeamRef}
      />
    {:else}
      <TeamInput bind:this={teamInputRef} onSelect={handleTeamSelect} />
    {/if}

    <!-- eslint-disable-next-line svelte/valid-compile, svelte/valid-compile -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="mb-4 mr-4" onkeydown={handleSubmitKeyDown}>
      <Tiptap
        class="mb-4 text-3xl font-semibold"
        placeholder="What is this post about?"
        onContentChange={recalculateIsSubmittable}
        json={titleContent}
        bind:this={titleEditorRef}
        type="title"
        disableDefaultExtensions
      />

      <Tiptap
        onContentChange={recalculateIsSubmittable}
        json={content}
        bind:this={editorRef}
        ignoreCmdEnter
        type="posts"
      />
    </div>
    <div class="flex justify-end">
      <Button disabled={!isSubmittable || $postMutation.isPending} onclick={handleSubmit}>
        Post <span class="text-muted-foreground text-xs">⌘+Enter</span>
      </Button>
    </div>
  </Dialog.Content>
</Dialog.Root>
