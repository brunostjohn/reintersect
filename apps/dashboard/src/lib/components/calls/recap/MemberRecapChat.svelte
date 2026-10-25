<script lang="ts">
  import type { RecapPaneProps, RecapPerson } from "@reintersect/recap-svelte";
  import type { CallRecapChatMessageRow } from "@reintersect/zero";
  import type { MessageStartRow } from "./types";
  import { m } from "@reintersect/copy/messages";
  import {
    RECAP_CHAT_ROW_PX,
    RecapChatRow,
    RecapHighlight,
    RecapListRetry,
    RecapListSkeleton,
    RecapListViewport,
    recapMessageKey,
  } from "@reintersect/recap-svelte";
  import { CALL_RECAP_CHAT_PAGE_SIZE, getCallRecapChatPageQuery, queries } from "@reintersect/zero";
  import { watch } from "runed";
  import { untrack } from "svelte";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import CallChatBody from "$lib/components/calls/panel/CallChatBody.svelte";
  import CallChatReactions from "$lib/components/calls/panel/CallChatReactions.svelte";
  import { useCallChatAnchors } from "$lib/components/calls/panel/callChatSurface.svelte";
  import SelectionToolbar from "$lib/components/textReactions/SelectionToolbar.svelte";
  import { ZeroVirtualList, type ZeroVirtualListController } from "$lib/components/zero";
  import { recapChatMessage } from "./recapRows";

  interface Props {
    callId: string;
    teamId: string | null;
    people: ReadonlyMap<string, RecapPerson>;
    pane: RecapPaneProps;
    controller?: ZeroVirtualListController<CallRecapChatMessageRow, MessageStartRow>;
  }

  let { callId, teamId, people, pane, controller = $bindable() }: Props = $props();

  const callNoun = useCallNoun();

  const chatAnchors = useCallChatAnchors(() => ({ presentation: "member" }));
  const highlight = new RecapHighlight();
  const initialTarget = untrack(() => pane.target?.key ?? null);

  let element = $state<HTMLDivElement>();
  let attempt = $state(0);
  let landing = $state(initialTarget);

  if (initialTarget !== null) highlight.show(initialTarget);

  watch(
    () => pane.target,
    (target) => {
      if (target === null) return;

      highlight.show(target.key);

      if (controller === undefined) landing = target.key;
      else controller.navigateToKey(target.key);
    },
    { lazy: true },
  );
</script>

<RecapListViewport kind="chat" bind:element class="-mx-2">
  {#key attempt}
    <ZeroVirtualList
      bind:controller
      getScrollElement={() => element ?? null}
      listDir="forward"
      listContextParams={{ callId, teamId }}
      getSingleQuery={({ id }) => ({
        query: queries.callRecap.chatMessage({ callId, teamId, messageId: id }),
      })}
      toStartRow={(row) => ({ id: row.id, createdAt: row.createdAt })}
      getPageQuery={({ limit, start, dir, inclusive }) => ({
        query: getCallRecapChatPageQuery({ callId, teamId, dir, limit, start, inclusive }),
      })}
      getRowKey={recapMessageKey}
      permalinkID={landing}
      pageSize={CALL_RECAP_CHAT_PAGE_SIZE}
      itemSize={RECAP_CHAT_ROW_PX}
    >
      {#snippet children(row)}
        <RecapChatRow
          message={recapChatMessage(row, people)}
          person={people.get(row.participantId)}
          viewer="member"
          highlighted={highlight.key === row.id}
        >
          {#snippet content(message)}
            <CallChatBody
              {message}
              content={message.body}
              memoKey={`recap:${message.id}:member`}
              anchors={chatAnchors.anchors}
              class="min-w-0 break-words text-sm"
            />
            <CallChatReactions reactions={message.reactions} class="pt-1" />
          {/snippet}
        </RecapChatRow>
      {/snippet}

      {#snippet listSkeleton()}
        <RecapListSkeleton label={m.calls_recap_chat_loading()} />
      {/snippet}

      {#snippet empty()}
        <p class="text-[13px] text-muted-foreground">
          {m.calls_recap_chat_empty({ noun: callNoun() })}
        </p>
      {/snippet}

      {#snippet permalinkNotFound()}
        <p class="pb-3 text-[13px] text-muted-foreground">{m.calls_recap_message_missing()}</p>
      {/snippet}

      {#snippet error()}
        <RecapListRetry message={m.calls_recap_chat_load_failed()} onRetry={() => (attempt += 1)} />
      {/snippet}
    </ZeroVirtualList>
  {/key}
</RecapListViewport>

{#if chatAnchors.selectionAnchor}
  <SelectionToolbar />
{/if}
