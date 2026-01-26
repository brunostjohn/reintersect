<script lang="ts">
  import { Button, Dialog, ScrollArea } from "@reintersect/ui";
  import { onMount, tick } from "svelte";
  import type { JSONContent } from "@tiptap/core";
  import { composerState, composerTeam } from "./composerState.svelte";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import TeamInput from "./TeamInput.svelte";
  import SelectedTeam from "./SelectedTeam.svelte";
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
  import { dev, testIdProps } from "$lib/utils";
  import { mutators } from "@/zero";
  import { PersistedState } from "runed";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";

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

    if (!titleEditorRef?.isContentEmpty() || !editorRef?.isEmpty()) {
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

  let selectedTeam = new PersistedState<string | null>(
    `drafts::${auth.orgId}::${auth.memberId}::composer::selectedTeam`,
    null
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
    return (
      !titleEditorRef?.isContentEmpty() &&
      !editorRef?.isContentEmpty() &&
      selectedTeam.current !== null &&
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

    const title = titleEditorRef?.getTrimmedContent();
    if (!title) return;

    const postTitle = slugify(removeMarkdown(convertToMarkdown(title as JSONContent, "title")), {
      lower: true,
      strict: true,
      trim: true,
    });
    const id = `${postTitle}-${createId().slice(0, 8)}`;

    const write = z.mutate(
      mutators.post.create({
        title,
        content: editorRef!.getTrimmedContent(),
        teamSlug: selectedTeam.current!,
        id,
      })
    );

    // aint gonna work until the client resolves
    await write.client;

    const teamSlug = selectedTeam.current;

    write.server.catch((e) => {
      if (dev) console.error(e);
      toast.error("Something went wrong while creating the conversation.", {
        description: "Please try again.",
      });

      goto(resolve(`/circles/${teamSlug}`));
    });

    goto(resolve(`/circles/${teamSlug}/conversation/${id}`));

    write.server.then(() => {
      isPending = false;
      composerState.open = false;
      composerState.hasUserFuckedWithComposer = false;
      composerState.resetOnNextOpen = true;

      titleEditorRef?.clearContent();
      editorRef?.clearContent();
      selectedTeam.current = null;
      selectedTeamIsLegit = false;
    });
    write.server.catch((e) => {
      if (dev) console.error(e);
      toast.error("Something went wrong while creating the conversation.", {
        description: "Please try again.",
      });
      isPending = false;
    });
  };
</script>

<svelte:window onkeydown={handleKeyDown} />

<Dialog.Root bind:open onOpenChange={handleOpenChange}>
  <Dialog.Content
    class="top-[50%] w-[70%] max-w-screen-xl overflow-x-hidden sm:rounded-xl lg:w-[64rem]"
  >
    {#key selectedTeam.current}
      {#if selectedTeam.current}
        <SelectedTeam
          slug={selectedTeam.current!}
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
      />

      <ScrollArea.Root class="max-h-[60vh] w-full" type="always">
        <Tiptap
          {...testIdProps("contentEditor")}
          onContentChange={recalculateIsSubmittable}
          json={content}
          bind:this={editorRef}
          ignoreCmdEnter
          type="posts"
          saveKey={`${auth.orgId}::${auth.memberId}::composer::content`}
          disableBubbleMenu
          class="w-full min-w-0 flex-1 [flex-basis:max-content]"
        />
      </ScrollArea.Root>
    </div>
    <div class="flex justify-end">
      <Button disabled={!isSubmittable || isPending} onclick={handleSubmit}>
        Start Conversation <span class="text-muted-foreground text-xs">⌘+Enter</span>
      </Button>
    </div>
  </Dialog.Content>
</Dialog.Root>
