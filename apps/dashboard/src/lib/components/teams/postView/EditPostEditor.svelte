<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import { m } from "@reintersect/copy/messages";
  import { getPolls } from "@reintersect/tiptap/isomorphic";
  import {
    createTiptap,
    getContentStatus,
    setIntegrationInsertTarget,
    Tiptap,
    trimJsonContent,
  } from "@reintersect/tiptap-svelte";
  import { AlertDialog, Button, cn } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { createHotkeysAttachment } from "@tanstack/svelte-hotkeys";
  import { useDebounce } from "runed";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { connectComposerLive } from "$lib/components/connect/connectComposer";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import {
    provideReintersectMention,
    sealMentionPinnedItems,
  } from "$lib/mentions/reintersectMention.svelte";
  import { provideRosterMentions } from "$lib/mentions/rosterMentionScope.svelte";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";

  interface Props {
    postId: string;
    teamId: string;
    external: boolean;
    originalContent: JSONContent;
    titleEditKey: string;
    contentEditKey: string;
    class?: string;
  }

  const {
    postId,
    teamId,
    external,
    originalContent,
    titleEditKey,
    contentEditKey,
    class: className,
  }: Props = $props();

  const polls = useZeroQuery(() => queries.polls.byDocument({ postId }));
  const circleConnection = useCircleConnection(() => teamId);
  const originallyHadPolls = $derived(getPolls(originalContent).length > 0);
  const awaitingPolls = $derived(originallyHadPolls && !polls.complete);
  let confirmRemoval = $state(false);

  setIntegrationInsertTarget(() => ({ kind: "circle", circleId: teamId, conversationId: postId }));
  // svelte-ignore state_referenced_locally -- these props select create-time editor content
  const titleEditor = createTiptap({
    type: "title",
    content: editDrafts.get(titleEditKey) ?? null,
    disableDefaultExtensions: true,
    autofocus: "end",
    placeholder: m.circles_edit_post_title_placeholder(),
    onContentChangeSync: () => debouncedTitleUpdate(),
    onEscapeEnd: () => contentEditor.focus("start"),
  });
  provideReintersectMention({
    surface: "conversation",
    editing: true,
    hidden: () =>
      connectComposerLive({
        external,
        complete: circleConnection.complete,
        live: circleConnection.identity?.live,
      }),
  });
  provideRosterMentions(() => teamId);
  // svelte-ignore state_referenced_locally -- these props select create-time editor content
  const contentEditor = createTiptap({
    type: "posts",
    content: editDrafts.get(contentEditKey) ?? null,
    placeholder: m.circles_edit_post_placeholder(),
    onContentChangeSync: () => debouncedContentUpdate(),
    onEscapeStart: () => titleEditor.focus("end"),
  });
  sealMentionPinnedItems();

  const handleAttachFile = () => {
    contentEditor.editor.commands.attachFile();
  };

  const edit = useZeroMutation(() => ({
    mutator: mutators.post.edit,
    errorMessage: m.circles_edit_post_failed(),
    onSuccess: () => {
      editDrafts.confirm(titleEditKey);
      editDrafts.confirm(contentEditKey);
    },
  }));

  const handleConfirm = (removalConfirmed = false) => {
    if (edit.isPending || awaitingPolls) return;
    const trimmedTitle = trimJsonContent(titleEditor.getJSON());
    if (trimmedTitle.content?.length === 0) return;

    const trimmedContent = trimJsonContent(contentEditor.getJSON());
    if (trimmedContent.content?.length === 0) return;

    const { ready } = getContentStatus(trimmedContent);
    if (!ready) return;

    const retainedPolls = new Set(getPolls(trimmedContent).map((poll) => poll.id));
    const confirmedRemovedPollIds = (polls.current ?? [])
      .filter((poll) => !retainedPolls.has(poll.id) && poll.firstVotedAt !== null)
      .map((poll) => poll.id);
    if (confirmedRemovedPollIds.length > 0 && !removalConfirmed) {
      confirmRemoval = true;
      return;
    }
    confirmRemoval = false;
    void edit.mutate({
      id: postId,
      title: trimmedTitle,
      content: trimmedContent,
      confirmedRemovedPollIds,
    });
  };

  const handleCancel = () => {
    if (edit.isPending) return;
    editDrafts.cancel(titleEditKey);
    editDrafts.cancel(contentEditKey);
  };

  const debouncedTitleUpdate = useDebounce(
    () => editDrafts.update(titleEditKey, titleEditor.getJSON()),
    500,
  );
  const debouncedContentUpdate = useDebounce(
    () => editDrafts.update(contentEditKey, contentEditor.getJSON()),
    500,
  );

  // Flush the live editor content into the drafts on key change or unmount. Editor state
  // outlives editor.destroy(), so this is safe regardless of teardown ordering.
  $effect(() => {
    const tKey = titleEditKey;
    const cKey = contentEditKey;
    return () => {
      editDrafts.update(tKey, titleEditor.getJSON());
      editDrafts.update(cKey, contentEditor.getJSON());
    };
  });

  const editHotkeys = createHotkeysAttachment([
    { hotkey: "Escape", callback: handleCancel },
    { hotkey: "Mod+Enter", callback: () => void handleConfirm() },
  ]);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class={cn("flex w-full flex-col gap-6", className)}
  {@attach editHotkeys}
  {@attach contentEditor.scrollTarget}
>
  <div class="flex flex-col gap-6" inert={edit.isPending}>
    <Tiptap
      controller={titleEditor}
      fuckYourPadding
      class="text-2xl font-semibold tracking-tight sm:text-3xl"
    />
    <Tiptap controller={contentEditor} fuckYourPadding />
  </div>
  <div class="flex items-center gap-2 pt-1">
    <Button
      variant="ghost"
      class="size-8 rounded-full text-muted-foreground hover:text-primary md:size-7"
      size="icon"
      disabled={edit.isPending}
      onclick={handleAttachFile}
    >
      <Paperclip class="size-4 md:size-4" />
    </Button>
    <div class="ml-auto flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        class="h-8 bg-transparent text-sm md:h-7"
        disabled={edit.isPending}
        onclick={handleCancel}
        >{m.common_actions_cancel()}</Button
      >
      <Button
        size="sm"
        class="h-8 border border-brand-500 bg-brand-600 text-sm text-white hover:border-brand-600 hover:bg-brand-700 md:h-7"
        disabled={edit.isPending || awaitingPolls}
        onclick={() => handleConfirm()}
        >{m.common_actions_save()}</Button
      >
    </div>
  </div>
</div>

<AlertDialog.Root bind:open={confirmRemoval}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.editor_poll_remove_title()}</AlertDialog.Title>
      <AlertDialog.Description>{m.editor_poll_delete_confirmation()}</AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>{m.common_actions_cancel()}</AlertDialog.Cancel>
      <AlertDialog.Action
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
        onclick={() => void handleConfirm(true)}
        >{m.editor_poll_remove_save()}</AlertDialog.Action
      >
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
