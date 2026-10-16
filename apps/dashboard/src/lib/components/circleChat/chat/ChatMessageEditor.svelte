<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { getPolls, getQuoteNodes, hasNode } from "@reintersect/tiptap/isomorphic";
  import {
    AgentBlock,
    createTiptap,
    getContentStatus,
    setIntegrationInsertTarget,
    Tiptap,
    trimJsonContent,
  } from "@reintersect/tiptap-svelte";
  import { AlertDialog, cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array, Either, Option } from "effect";
  import { useDebounce } from "runed";
  import { getAllContexts } from "svelte";
  import { useRowSync, useZeroQuery } from "$lib/components/zero";
  import { composerEscape } from "$lib/composerEscape";
  import { cmdOrCtrl } from "$lib/hooks";
  import {
    provideReintersectMention,
    sealMentionPinnedItems,
  } from "$lib/mentions/reintersectMention.svelte";
  import { useSendKeyPreferences } from "$lib/preferences";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import { useChatInteraction } from "./chatInteraction.svelte";

  interface Props {
    messageId: string;
    editKey: string;
    class?: string;
  }

  const { messageId, editKey, class: className }: Props = $props();

  const rowSync = useRowSync();
  const sendKeys = useSendKeyPreferences();
  const { surface } = useChatInteraction();

  // svelte-ignore state_referenced_locally -- this prop identifies the row to refresh at initialization
  rowSync?.refresh(messageId);

  surface.provideMentions();

  const edit = surface.useEdit({
    onSaved: (id) => {
      editDrafts.confirm(editKey);
      rowSync?.refresh(id);
    },
  });

  // svelte-ignore state_referenced_locally -- this prop selects create-time editor content
  const draft = editDrafts.get(editKey) ?? null;
  const contexts = new Map(getAllContexts());
  const polls = Array.map(getPolls(draft), ({ id }) =>
    useZeroQuery(() => queries.polls.byId({ pollId: id })),
  );

  let confirmRemoval = $state(false);

  const reintersectMention = provideReintersectMention({
    ...surface.useReintersectMention(),
    editing: true,
  });
  setIntegrationInsertTarget(() => surface.integrationTarget);
  const tiptap = createTiptap({
    type: "messages",
    content: draft,
    tables: true,
    polls: hasNode(draft, "poll"),
    quotes: surface.quotes || Array.isNonEmptyReadonlyArray(getQuoteNodes(draft)),
    disableDefaultExtensions: true,
    autofocus: "end",
    placeholder: m.common_forms_edit_message_placeholder(),
    extensions: [
      composerEscape(() => cancelEdit()),
      ...(hasNode(draft, AgentBlock.name) ? [AgentBlock.configure({ contexts })] : []),
    ],
    onSend: () => save(),
    onContentChangeSync: () => debouncedDraftUpdate(),
  });
  sealMentionPinnedItems();

  const opensWhole =
    draft === null || Either.isRight(Either.try(() => tiptap.editor.schema.nodeFromJSON(draft)));
  const awaitingPolls = $derived(Array.some(polls, (poll) => !poll.complete));

  const save = (removalConfirmed = false) => {
    if (!opensWhole || awaitingPolls) return;

    const trimmed: JSONContent = trimJsonContent(tiptap.getJSON());

    if (trimmed.content?.length === 0 || !getContentStatus(trimmed).ready) return;

    const retained = new Set(Array.map(getPolls(trimmed), ({ id }) => id));
    const confirmedRemovedPollIds = Array.filterMap(polls, (poll) =>
      Option.fromNullable(poll.current).pipe(
        Option.filter(({ id, firstVotedAt }) => !retained.has(id) && firstVotedAt !== null),
        Option.map(({ id }) => id),
      ),
    );

    if (Array.isNonEmptyArray(confirmedRemovedPollIds) && !removalConfirmed) {
      confirmRemoval = true;

      return;
    }

    confirmRemoval = false;
    edit({ messageId, content: trimmed, confirmedRemovedPollIds });
  };

  const cancel = () => {
    editDrafts.cancel(editKey);
  };

  const cancelEdit = () => {
    cancel();

    return true;
  };

  const debouncedDraftUpdate = useDebounce(() => editDrafts.update(editKey, tiptap.getJSON()), 500);

  $effect(() => {
    const key = editKey;

    return () => {
      if (opensWhole) editDrafts.update(key, tiptap.getJSON());
    };
  });
</script>

{#if opensWhole}
  <div
    class={cn("w-full", className)}
    data-reintersect-mention={reintersectMention.availability}
    {@attach tiptap.scrollTarget}
  >
    <div
      class="w-full overflow-hidden rounded-lg border border-border/70 bg-background px-3 py-1.5"
    >
      <Tiptap controller={tiptap} fuckYourPadding />
    </div>
    <div class="flex items-center gap-1.5 py-1 text-xs text-muted-foreground">
      <button type="button" class="rounded-sm hover:text-foreground" onclick={cancel}>
        {m.circle_chat_stream_edit_cancel()}
      </button>
      <span aria-hidden="true">·</span>
      <button type="button" class="rounded-sm hover:text-foreground" onclick={() => save()}>
        {m.circle_chat_stream_edit_save({
          key: sendKeys.messagesSendOnEnter
            ? m.common_labels_enter_key()
            : m.common_labels_modifier_enter_key({ modifier: cmdOrCtrl }),
        })}
      </button>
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
          onclick={() => save(true)}
        >
          {m.editor_poll_remove_save()}
        </AlertDialog.Action>
      </AlertDialog.Footer>
    </AlertDialog.Content>
  </AlertDialog.Root>
{:else}
  <div
    class={cn("flex w-full items-center gap-1.5 py-1 text-xs text-muted-foreground", className)}
    data-testid="chat-edit-unsupported"
  >
    <p role="status">{m.circle_chat_stream_edit_unsupported()}</p>
    <span aria-hidden="true">·</span>
    <button type="button" class="rounded-sm hover:text-foreground" onclick={cancel}>
      {m.common_actions_cancel()}
    </button>
  </div>
{/if}
