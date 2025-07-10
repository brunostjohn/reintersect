<script lang="ts">
  import { Button, Dialog } from "@reintersect/ui";
  import { onMount, tick } from "svelte";
  import type { JSONContent } from "@tiptap/core";
  import { composerState, composerTeam } from "./composerState.svelte";
  import { Tiptap } from "@reintersect/ui";
  import TeamInput from "./TeamInput.svelte";
  import SelectedTeam from "./SelectedTeam.svelte";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { createPostMutation } from "../teams/newPostMutation.svelte";
  import { useDebounce } from "runed";
  import { posthog } from "$lib/posthog";
  import { useQueryClient } from "@tanstack/svelte-query";

  const open = useQueryState("composer", parseAsBoolean.withDefault(false));

  const handleInitTasks = async () => {
    await tick();
    await tick();
    await tick();

    if (composerTeam.team) {
      selectedTeam = composerTeam.team;
      composerTeam.team = null;
    }

    if (selectedTeam !== null && title.trim().length > 0) {
      editorRef?.focusEditor();
      return;
    }

    if (selectedTeam !== null && title.trim().length === 0) {
      selectedTeamRef?.blur();
      titleRef?.focus();
      return;
    }

    if (selectedTeam === null) {
      teamInputRef?.focus();
      return;
    }
  };
  const handleExitTasks = () => {
    if (title.trim().length > 0 || !editorRef?.isEmpty()) {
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

  let title = $state("");
  let titleRef: HTMLTextAreaElement | null = $state(null);
  let content = $state<JSONContent | null>(null);

  const handleTitleInput = () => {
    if (!titleRef) return;

    titleRef.style.height = "auto";
    titleRef.style.height = `${titleRef.scrollHeight}px`;
    title = title.replace(/\n/g, "");
  };

  const handleTitleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      titleRef?.blur();
      editorRef?.focusEditor();
    }

    if ((e.key === "ArrowLeft" && title.trim().length === 0) || e.key === "ArrowUp") {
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
    titleRef?.focus();
  };

  const handleTeamRemove = () => {
    selectedTeam = null;
    selectedTeamIsLegit = false;
    tick().then(() => {
      teamInputRef?.focus();
    });
  };

  let isSubmittable = $state(false);
  const recalculateIsSubmittable = useDebounce(() => {
    isSubmittable =
      title.trim().length > 0 &&
      content !== null &&
      "content" in (content?.content?.[0] ?? {}) &&
      selectedTeam !== null &&
      selectedTeamIsLegit &&
      !editorRef?.isEmpty();
  }, 50);

  let selectedTeamIsLegit = $state(false);
  const handleSelectedTeamIsLegit = () => {
    selectedTeamIsLegit = true;
    recalculateIsSubmittable();
  };

  const handleContentChange = (newContent: JSONContent) => {
    content = newContent;
    recalculateIsSubmittable();
  };

  const handleSubmit = async () => {
    if (!isSubmittable) return;
    await $postMutation.mutateAsync({ title, content: $state.snapshot(content)! });
  };

  const queryClient = useQueryClient();
  const postMutation = createPostMutation(queryClient, () => ({
    teamSlug: selectedTeam!,
    onsubmit: () => {
      title = "";
      editorRef?.clearContent();
      selectedTeam = null;
      composerState.open = false;
      composerState.hasUserFuckedWithComposer = true;
      selectedTeamIsLegit = false;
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
    <textarea
      class="mr-6N mx-4 mb-2 resize-none break-words bg-transparent text-3xl font-bold !outline-none !ring-0 placeholder:text-3xl placeholder:font-bold"
      placeholder="What is this post about?"
      bind:value={title}
      rows={1}
      oninput={handleTitleInput}
      wrap="soft"
      bind:this={titleRef}
      onkeydown={handleTitleKeyDown}
    ></textarea>
    <!-- eslint-disable-next-line svelte/valid-compile, svelte/valid-compile -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="mb-4 mr-4 flex gap-2" onkeydown={handleSubmitKeyDown}>
      <Tiptap
        json={content}
        onContentChange={handleContentChange}
        bind:this={editorRef}
        ignoreCmdEnter
      />
    </div>
    <div class="flex justify-end">
      <Button disabled={!isSubmittable || $postMutation.isPending} onclick={handleSubmit}>
        Post <span class="text-xs text-muted-foreground">⌘+Enter</span>
      </Button>
    </div>
  </Dialog.Content>
</Dialog.Root>
