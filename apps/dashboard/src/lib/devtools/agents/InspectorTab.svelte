<script lang="ts">
  import { Badge, Table } from "@reintersect/ui";
  import { agentChatDevTools } from "$lib/devtools/agentChatDevTools.svelte";
  import JSONViewer from "$lib/devtools/JSONViewer.svelte";

  const handle = $derived(agentChatDevTools.handle);

  const messages = $derived.by(() => {
    if (handle === null) return [];

    void handle.liveVersion;

    return $state.snapshot(handle.chat.messages);
  });

  const rows = $derived(
    handle === null
      ? []
      : [
          { label: "Conversation", value: handle.conversationId ?? "unsaved" },
          { label: "Chat status", value: handle.chat.status },
          { label: "Turn phase", value: handle.turnPhase },
          { label: "Ongoing stream", value: handle.ongoingStreamId ?? "none" },
          { label: "Reconnect attempts", value: String(handle.reconnectAttempts) },
          { label: "Exhausted reconnects", value: String(handle.hasExhaustedReconnects) },
          { label: "Stopping", value: String(handle.isStopping) },
          { label: "Live tail rows", value: String(handle.liveTailRows) },
        ],
  );
</script>

<div class="flex h-full flex-col gap-4 p-2">
  {#if handle === null}
    <p class="text-sm text-muted-foreground">Open an agent conversation to inspect its state.</p>
  {:else}
    <div class="flex flex-row items-center gap-2">
      <Badge variant="secondary">{messages.length} chat messages</Badge>
      {#if agentChatDevTools.scripted !== null}
        <Badge variant="outline">Scripted transport active</Badge>
      {/if}
    </div>

    <Table.Root class="h-max max-w-xl">
      <Table.Body>
        {#each rows as row (row.label)}
          <Table.Row>
            <Table.Cell class="font-medium">{row.label}</Table.Cell>
            <Table.Cell>{row.value}</Table.Cell>
          </Table.Row>
        {/each}
      </Table.Body>
    </Table.Root>

    <div>
      <p class="mb-1 text-sm font-medium">chat.messages</p>
      <JSONViewer data={messages} />
    </div>
  {/if}
</div>
