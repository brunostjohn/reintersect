<script lang="ts">
  import { Button, Dialog } from "@reintersect/ui";
  import { onMount, tick } from "svelte";
  import type { JSONContent } from "@tiptap/core";
  import { composerState, composerTeam } from "./composerState.svelte";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import TeamInput from "./TeamInput.svelte";
  import SelectedTeam from "./SelectedTeam.svelte";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { useDebounce } from "runed";
  import { posthog } from "$lib/posthog";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";
  import slugify from "slugify";
  import removeMarkdown from "remove-markdown";
  import { convertToMarkdown } from "$lib/markdownConvert";
  import { toast } from "svelte-sonner";
  import { dev } from "$app/environment";

  let open = $state(false);

  const handleInitTasks = async () => {
    console.log("handleInitTasks");
    await tick();
    await tick();
    await tick();

    console.log("handleInitTasks 2");
    if (composerState.resetOnNextOpen) {
      composerState.resetOnNextOpen = false;
      titleEditorRef?.clearContent();
      editorRef?.clearContent();
      selectedTeam = null;
      selectedTeamIsLegit = false;
    }

    await tick();

    console.log("composerTeam.team", composerTeam.team);
    console.log("selectedTeam", selectedTeam);
    console.log("selectedTeamRef", selectedTeamRef);
    console.log("teamInputRef", teamInputRef);

    if (composerTeam.team) {
      selectedTeam = composerTeam.team;
      composerTeam.team = null;
    }

    // console.log("composerTeam.team", composerTeam.team);
    // console.log("selectedTeam", selectedTeam);
    // console.log("selectedTeamRef", selectedTeamRef);
    // console.log("teamInputRef", teamInputRef);

    await tick();

    // console.log("composerTeam.team", composerTeam.team);
    // console.log("selectedTeam", selectedTeam);
    // console.log("selectedTeamRef", selectedTeamRef);
    // console.log("teamInputRef", teamInputRef);

    if (selectedTeam !== null && !titleEditorRef?.isContentEmpty()) {
      console.log("editorRef?.focusEditor()", editorRef);
      editorRef?.focusEditor();
      return;
    }

    if (selectedTeam !== null && titleEditorRef?.isContentEmpty()) {
      console.log("titleEditorRef?.focusEditor()", titleEditorRef);
      //selectedTeamRef?.blur();
      titleEditorRef?.focusEditor();
      return;
    }

    if (selectedTeam === null) {
      console.log("teamInputRef?.focus()", teamInputRef);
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
    console.log("handleOpenChange", open);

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
    console.log("handleComposerStateChange", newOpen);
    open = newOpen;
    handleOpenChange(open);
  };

  onMount(() => {
    console.log("onMount");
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

  const z = useZero();
  let isPending = $state(false);
  const handleSubmit = async () => {
    if (!canSubmit()) return; // No racing the debounce

    isPending = true;

    const title = titleEditorRef?.getTrimmedContent()!;

    const postTitle = slugify(removeMarkdown(convertToMarkdown(title as JSONContent, "title")), {
      lower: true,
      strict: true,
      trim: true,
    });
    const id = `${postTitle}-${createId().slice(0, 8)}`;

    const write = z.current.mutate.post.create({
      title,
      content: editorRef?.getTrimmedContent()!,
      teamSlug: selectedTeam!,
      id,
    });

    // aint gonna work until the client resolves
    await write.client;

    const teamSlug = selectedTeam;

    write.server.catch((e) => {
      if (dev) console.error(e);
      toast.error("Something went wrong while creating the post.", {
        description: "Please try again.",
      });

      goto(resolve(`/circles/${teamSlug}`));
    });

    composerState.open = false;
    composerState.hasUserFuckedWithComposer = false;
    composerState.resetOnNextOpen = true;

    goto(resolve(`/circles/${teamSlug}/conversation/${id}`));

    isPending = false;
  };
</script>

<svelte:window onkeydown={handleKeyDown} />

<Dialog.Root bind:open onOpenChange={handleOpenChange}>
  <Dialog.Content class="top-[50%] w-[70%] max-w-screen-xl sm:rounded-xl lg:w-[64rem]">
    {#key selectedTeam}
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
    {/key}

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
      <Button disabled={!isSubmittable || isPending} onclick={handleSubmit}>
        Post <span class="text-muted-foreground text-xs">⌘+Enter</span>
      </Button>
    </div>
  </Dialog.Content>
</Dialog.Root>
