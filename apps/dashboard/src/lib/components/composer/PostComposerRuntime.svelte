<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { ResolvedComposerSource } from "./types";
  import { createTiptap, getDocStatus } from "@reintersect/tiptap/svelte";
  import { AlertDialog, IsPhone } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import ComposerFrame from "$lib/components/composer/ComposerFrame.svelte";
  import {
    createComposerPersistence,
    getComposerSeed,
  } from "$lib/components/composer/composerPersistence.svelte";
  import SimilarConversations from "$lib/components/composer/SimilarConversations.svelte";
  import { createSimilarConversationsSearch } from "$lib/components/composer/similarConversationsSearch.svelte";
  import { usePostComposerSession } from "$lib/components/composer/usePostComposerSession.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    source: ResolvedComposerSource;
    keyboardInset: number;
    circles: NonNullable<QueryResultType<typeof queries.circles.myCircles>>;
    finalizeClose: () => void;
  }

  const { source, keyboardInset, circles, finalizeClose }: Props = $props();

  const isPhone = new IsPhone();
  const auth = useAuthContext();

  // svelte-ignore state_referenced_locally
  const seed = getComposerSeed(source);
  const titleEditor = createTiptap({
    type: "title",
    placeholder: "What is this conversation about?",
    disableDefaultExtensions: true,
    ...(seed ? { content: seed.title } : {}),
    onIgnoredEnter: () => contentEditor.focus(),
    onEscapeStart: () => frameRef?.focusCircleSelector(),
    onEscapeEnd: () => contentEditor.focus("start"),
  });
  const contentEditor = createTiptap({
    type: "posts",
    placeholder: "/ for commands",
    ...(seed ? { content: seed.content } : {}),
    scrollMargin: () => (isPhone.current ? keyboardInset + 120 : undefined),
    scrollThreshold: () => (isPhone.current ? keyboardInset + 120 : undefined),
    onEscapeStart: () => titleEditor.focus("end"),
  });
  // svelte-ignore state_referenced_locally
  const persistence = createComposerPersistence({
    source,
    title: titleEditor,
    content: contentEditor,
  });

  let frameRef = $state<ReturnType<typeof ComposerFrame> | null>(null);

  const selectedCircle = $derived(
    circles.find(({ team }) => team?.id === persistence.teamId)?.team,
  );
  const similarConversations = createSimilarConversationsSearch({
    title: titleEditor,
    content: contentEditor,
    teamId: () => selectedCircle?.id,
    enabled: () => !isPhone.current,
    auth,
  });
  const composer = usePostComposerSession({
    title: titleEditor,
    content: contentEditor,
    persistence,
    selectedCircle: () => selectedCircle,
    similarSearchOutcome: () => similarConversations.outcome,
    focusCircleSelector: () => frameRef?.focusCircleSelector(),
    finalizeClose: () => finalizeClose(),
  });

  const titleHasContent = titleEditor.derived((editor) => !getDocStatus(editor.state.doc).isEmpty);
  const contentReady = contentEditor.derived((editor) => getDocStatus(editor.state.doc).ready);
  const isSubmittable = $derived(
    titleHasContent.current && contentReady.current && Boolean(selectedCircle),
  );
  const { saveAsDraft } = persistence;
  const canSaveDraft = $derived(saveAsDraft?.canSave ?? false);

  const handleCircleSelect = (circleId: string) => {
    persistence.teamId = circleId;
    if (!isPhone.current) titleEditor.focus();
  };
  const submit = () => void composer.submit();
  const saveDraft = () => void composer.saveDraft();

  export const handleCloseRequest = (intent: "explicit" | "passive" = "explicit") =>
    composer.requestClose(intent);
</script>

<ComposerFrame
  bind:this={frameRef}
  mobile={isPhone.current}
  {keyboardInset}
  {titleEditor}
  {contentEditor}
  {circles}
  selectedCircleId={persistence.teamId}
  onCircleSelect={handleCircleSelect}
  primaryLabel="Post"
  primaryDisabled={!isSubmittable}
  primaryPending={composer.primaryPending}
  onPrimary={submit}
>
  {#snippet belowEditors()}
    <SimilarConversations
      hits={similarConversations.hits}
      refreshFailed={similarConversations.refreshFailed}
      teamId={selectedCircle?.id}
      onOpenConversation={(event) => composer.openSimilarConversation(event)}
    />
  {/snippet}
  {#snippet headerEnd()}
    {#if saveAsDraft && canSaveDraft}
      <button
        type="button"
        {...testIdProps("saveDraftButton")}
        class="inline-flex h-9 items-center justify-center rounded-full px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={saveDraft}
      >
        Save as draft
      </button>
    {/if}
  {/snippet}
</ComposerFrame>

{#if saveAsDraft}
  <AlertDialog.Root bind:open={composer.promptOpen}>
    <AlertDialog.Content {...testIdProps("composerClosePrompt")}>
      <AlertDialog.Header>
        <AlertDialog.Title>Save to drafts?</AlertDialog.Title>
        <AlertDialog.Description>
          {#if persistence.hasUnresolvedUploads}
            A file is still uploading. Wait for it to finish, or discard this conversation.
          {:else}
            You can pick this conversation up later from your drafts.
          {/if}
        </AlertDialog.Description>
      </AlertDialog.Header>
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <AlertDialog.Action
          {...testIdProps("discardDraftAction")}
          class="border border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground"
          onclick={() => composer.discard()}
        >
          Discard
        </AlertDialog.Action>
        <div class="flex flex-col-reverse gap-2 sm:flex-row">
          <AlertDialog.Cancel onclick={() => composer.keepEditing()}>Cancel</AlertDialog.Cancel>
          <AlertDialog.Action
            {...testIdProps("saveDraftAction")}
            class="bg-brand-600 text-white hover:bg-brand-700"
            disabled={!canSaveDraft}
            onclick={saveDraft}
          >
            Save
          </AlertDialog.Action>
        </div>
      </div>
    </AlertDialog.Content>
  </AlertDialog.Root>
{/if}
