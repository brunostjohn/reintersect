<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { ComposerCloseReason, ResolvedComposerSource } from "./types";
  import { m } from "@reintersect/copy/messages";
  import {
    createTiptap,
    getDocStatus,
    setIntegrationInsertTarget,
  } from "@reintersect/tiptap-svelte";
  import { AlertDialog, IsPhone } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { BeforePostStrip, draftText, useBeforePost } from "$lib/components/composer/beforePost";
  import ComposerFrame from "$lib/components/composer/ComposerFrame.svelte";
  import { composerCircleId } from "$lib/components/composer/composerCircles";
  import {
    createComposerPersistence,
    getComposerSeed,
  } from "$lib/components/composer/composerPersistence.svelte";
  import SimilarConversations from "$lib/components/composer/SimilarConversations.svelte";
  import { createSimilarConversationsSearch } from "$lib/components/composer/similarConversationsSearch.svelte";
  import { usePostComposerSession } from "$lib/components/composer/usePostComposerSession.svelte";
  import ConnectPostMentionNotice from "$lib/components/connect/ConnectPostMentionNotice.svelte";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { connectComposerLive } from "$lib/components/connect/connectComposer";
  import { MentionShareGate, useMentionShareGate } from "$lib/components/mentionShareGate";
  import { useMemoryExtrasFeature } from "$lib/hooks";
  import {
    provideReintersectMention,
    sealMentionPinnedItems,
    useReintersectMentioned,
  } from "$lib/mentions/reintersectMention.svelte";
  import { provideRosterMentions } from "$lib/mentions/rosterMentionScope.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    source: ResolvedComposerSource;
    circles: NonNullable<QueryResultType<typeof queries.circles.myCircles>>;
    chatCircleIds: ReadonlyArray<string>;
    circlesSettled: boolean;
    finalizeClose: (reason: ComposerCloseReason) => void;
  }

  const { source, circles, chatCircleIds, circlesSettled, finalizeClose }: Props = $props();

  const isPhone = new IsPhone();
  const auth = useAuthContext();
  const extras = useMemoryExtrasFeature();

  // svelte-ignore state_referenced_locally
  const seed = getComposerSeed(source);
  const titleEditor = createTiptap({
    type: "title",
    placeholder: m.composer_title_placeholder(),
    disableDefaultExtensions: true,
    ...(seed ? { content: seed.title } : {}),
    onIgnoredEnter: () => contentEditor.focus(),
    onEscapeStart: () => frameRef?.focusCircleSelector(),
    onEscapeEnd: () => contentEditor.focus("start"),
  });
  provideReintersectMention({
    surface: "conversation",
    hidden: () =>
      connectComposerLive({
        external: selectedCircle?.external === true,
        complete: selectedConnection.complete,
        live: selectedConnection.identity?.live,
      }),
  });
  provideRosterMentions(() => selectedCircle?.id);
  setIntegrationInsertTarget(() =>
    selectedCircle ? { kind: "circle", circleId: selectedCircle.id } : undefined,
  );
  const contentEditor = createTiptap({
    type: "posts",
    placeholder: "/ for commands",
    ...(seed ? { content: seed.content } : {}),
    onEscapeStart: () => titleEditor.focus("end"),
  });
  sealMentionPinnedItems();
  const agentMentioned = useReintersectMentioned(contentEditor);
  // svelte-ignore state_referenced_locally
  const persistence = createComposerPersistence({
    source,
    title: titleEditor,
    content: contentEditor,
  });

  let frameRef = $state<ReturnType<typeof ComposerFrame> | null>(null);

  const circleId = $derived(
    source.type === "working"
      ? composerCircleId({ requestedId: persistence.teamId, circles, chatCircleIds })
      : persistence.teamId,
  );
  const selectedCircle = $derived(circles.find(({ team }) => team?.id === circleId)?.team);
  const selectedConnection = useCircleConnection(() => selectedCircle?.id);
  const similarConversations = createSimilarConversationsSearch({
    title: titleEditor,
    content: contentEditor,
    teamId: () => selectedCircle?.id,
    enabled: () => !isPhone.current,
    auth,
  });
  const draftTitle = titleEditor.derived(draftText);
  const draftContent = contentEditor.derived(draftText);
  const beforePost = useBeforePost({
    enabled: () => extras.current,
    title: () => draftTitle.current,
    content: () => draftContent.current,
    titleFocused: () => titleEditor.isFocused,
  });
  const composer = usePostComposerSession({
    autoFocus: !isPhone.current,
    title: titleEditor,
    content: contentEditor,
    persistence,
    selectedCircle: () => selectedCircle,
    similarSearchOutcome: () => similarConversations.outcome,
    focusCircleSelector: () => frameRef?.focusCircleSelector(),
    finalizeClose: (reason) => finalizeClose(reason),
  });

  const titleHasContent = titleEditor.derived((editor) => !getDocStatus(editor.state.doc).isEmpty);
  const contentReady = contentEditor.derived((editor) => getDocStatus(editor.state.doc).ready);
  const isSubmittable = $derived(
    titleHasContent.current && contentReady.current && Boolean(selectedCircle),
  );
  const { saveAsDraft } = persistence;
  const canSaveDraft = $derived(saveAsDraft?.canSave ?? false);

  $effect(() => {
    if (!circlesSettled || circleId === persistence.teamId) return;

    persistence.teamId = circleId;
  });

  const handleCircleSelect = (pickedId: string) => {
    persistence.teamId = pickedId;
    if (!isPhone.current) titleEditor.focus();
  };
  const shareGate = useMentionShareGate({
    audience: () =>
      selectedCircle
        ? {
            kind: "circle",
            id: selectedCircle.id,
            name: selectedCircle.name,
            emoji: selectedCircle.emoji,
          }
        : undefined,
    surface: "post",
  });

  const submit = () => shareGate.guard(contentEditor.getJSON(), () => void composer.submit());
  const saveDraft = () => void composer.saveDraft();

  export const handleCloseRequest = (intent: "explicit" | "passive" = "explicit") =>
    composer.requestClose(intent);
</script>

<ComposerFrame
  bind:this={frameRef}
  mobile={isPhone.current}
  {titleEditor}
  {contentEditor}
  {circles}
  selectedCircleId={circleId}
  chatCirclesHidden={chatCircleIds.length > 0}
  onCircleSelect={handleCircleSelect}
  primaryLabel={m.common_actions_post()}
  primaryDisabled={!isSubmittable}
  primaryPending={composer.primaryPending}
  onPrimary={submit}
>
  {#snippet belowEditors()}
    <div
      {...testIdProps("composerHints")}
      class="flex max-h-[calc((100dvh-3.5rem)/3)] min-h-0 w-full min-w-0 flex-col gap-2 overflow-y-auto overscroll-none [scrollbar-gutter:stable] [&:not(:has(>*))]:hidden"
    >
      <ConnectPostMentionNotice teamId={selectedCircle?.id} mentioned={agentMentioned.current} />

      <BeforePostStrip
        targetCircleId={selectedCircle?.id}
        settled={beforePost.settled}
        state={beforePost.state}
        query={beforePost.query}
        ondismiss={() => beforePost.dismiss()}
      />

      <SimilarConversations
        hits={similarConversations.hits}
        refreshFailed={similarConversations.refreshFailed}
        teamId={selectedCircle?.id}
        onOpenConversation={(event) => composer.openSimilarConversation(event)}
      />
    </div>
  {/snippet}
  {#snippet headerEnd()}
    {#if saveAsDraft && canSaveDraft}
      <button
        type="button"
        {...testIdProps("saveDraftButton")}
        class="inline-flex h-9 items-center justify-center rounded-full px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={saveDraft}
      >
        {m.composer_save_as_draft()}
      </button>
    {/if}
  {/snippet}
</ComposerFrame>

<MentionShareGate gate={shareGate} />

{#if saveAsDraft}
  <AlertDialog.Root bind:open={composer.promptOpen}>
    <AlertDialog.Content {...testIdProps("composerClosePrompt")}>
      <AlertDialog.Header>
        <AlertDialog.Title>{m.composer_close_prompt_title()}</AlertDialog.Title>
        <AlertDialog.Description>
          {#if persistence.hasUnresolvedUploads}
            {m.composer_close_prompt_uploading()}
          {:else}
            {m.composer_close_prompt_description()}
          {/if}
        </AlertDialog.Description>
      </AlertDialog.Header>
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <AlertDialog.Action
          {...testIdProps("discardDraftAction")}
          class="border border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground"
          onclick={() => composer.discard()}
        >
          {m.composer_close_prompt_discard()}
        </AlertDialog.Action>
        <div class="flex flex-col-reverse gap-2 sm:flex-row">
          <AlertDialog.Cancel onclick={() => composer.keepEditing()}
            >{m.common_actions_cancel()}</AlertDialog.Cancel
          >
          <AlertDialog.Action
            {...testIdProps("saveDraftAction")}
            class="bg-brand-600 text-white hover:bg-brand-700"
            disabled={!canSaveDraft}
            onclick={saveDraft}
          >
            {m.common_actions_save()}
          </AlertDialog.Action>
        </div>
      </div>
    </AlertDialog.Content>
  </AlertDialog.Root>
{/if}
