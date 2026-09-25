<script lang="ts">
  import type { McpConnectionRow } from "./types";
  import Plug from "@lucide/svelte/icons/plug";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { eq, McpRPCClient } from "$lib/effect";
  import McpConnectionRowItem from "./McpConnectionRow.svelte";
  import McpDisconnectDialog from "./McpDisconnectDialog.svelte";

  interface Props {
    rows: ReadonlyArray<McpConnectionRow>;
    loading: boolean;
    failed: boolean;
    onRetry: () => void;
    onDisconnected: () => void;
  }

  const { rows, loading, failed, onRetry, onDisconnected }: Props = $props();

  const SKELETON_ROWS = [0, 1, 2];

  let disconnectTarget = $state<McpConnectionRow | null>(null);
  let disconnectDialogOpen = $state(false);

  const disconnectMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["mcpConnections", "disconnect"],
      mutationFn: Effect.fnUntraced(function* (target: McpConnectionRow) {
        const client = yield* McpRPCClient;

        return yield* client.DisconnectMcpClient({ clientId: target.clientId });
      }),
      // biome-ignore lint/suspicious/noConfusingVoidType: matches the mutation's Effect<void> result
      onSuccess: (_result: void, target: McpConnectionRow) => {
        if (disconnectTarget?.clientId === target.clientId) disconnectDialogOpen = false;
        toast.success(m.settings_user_mcp_disconnected_toast({ name: target.name }));
        onDisconnected();
      },
      onError: (_error: unknown, target: McpConnectionRow) => {
        toast.error(m.settings_user_mcp_disconnect_failed_toast({ name: target.name }));
      },
    }),
  );

  const requestDisconnect = (row: McpConnectionRow) => {
    disconnectTarget = row;
    disconnectDialogOpen = true;
  };
</script>

<McpDisconnectDialog
  bind:open={disconnectDialogOpen}
  name={disconnectTarget?.name ?? m.settings_user_mcp_this_client()}
  pending={disconnectMutation.isPending}
  onConfirm={() => {
    if (disconnectTarget) disconnectMutation.mutate(disconnectTarget);
  }}
/>

<div class="overflow-hidden rounded-xl border border-muted-foreground/20">
  {#if failed && rows.length === 0}
    <div
      class="flex min-h-56 flex-col items-center justify-center px-6 text-center"
      role="alert"
      data-testid="mcp-connections-error"
    >
      <span class="mb-4 rounded-full bg-destructive/10 p-3 text-destructive" aria-hidden="true">
        <TriangleAlert class="size-5" />
      </span>
      <h4 class="font-medium">{m.settings_user_mcp_load_error_title()}</h4>
      <p class="mt-1 max-w-sm text-sm text-muted-foreground">
        {m.settings_agents_connectors_load_failed_description()}
      </p>
      <Button class="mt-4" variant="outline" size="sm" onclick={onRetry}>
        <RotateCcw class="size-3.5" />
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if loading && rows.length === 0}
    {#each SKELETON_ROWS as row, index (row)}
      {#if index > 0}
        <div class="border-t border-border/70"></div>
      {/if}
      <div class="flex items-center gap-3.5 px-4 py-4 sm:px-5" data-testid="mcp-skeleton-row">
        <Skeleton class="size-4 shrink-0 rounded" />
        <div class="min-w-0 flex-1 space-y-1.5">
          <Skeleton class="h-4 w-28" />
          <Skeleton class="h-3 w-44" />
        </div>
        <Skeleton class="hidden h-3 w-32 sm:block" />
        <Skeleton class="size-6 shrink-0 rounded-full" />
      </div>
    {/each}
  {:else if rows.length === 0}
    <div
      class="flex min-h-56 flex-col items-center justify-center px-6 text-center"
      data-testid="mcp-connections-empty"
    >
      <span class="mb-4 rounded-full bg-muted p-3 text-muted-foreground" aria-hidden="true">
        <Plug class="size-5" />
      </span>
      <h4 class="font-medium">{m.settings_user_mcp_empty_title()}</h4>
      <p class="mt-1 max-w-sm text-sm text-muted-foreground">
        {m.settings_user_mcp_empty_description()}
      </p>
    </div>
  {:else}
    {#each rows as row, index (row.clientId)}
      {#if index > 0}
        <div class="border-t border-border/70"></div>
      {/if}
      <McpConnectionRowItem {row} onDisconnect={requestDisconnect} />
    {/each}
  {/if}
</div>
