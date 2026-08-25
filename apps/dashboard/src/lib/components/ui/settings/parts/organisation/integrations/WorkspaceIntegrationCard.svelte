<script lang="ts">
  import type { WorkspaceIntegrationDefinition, WorkspaceIntegrationQueryRow } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Button } from "@reintersect/ui";
  import { formatConnectionDate } from "$lib/components/connections";

  interface Props {
    integration: WorkspaceIntegrationDefinition;
    row: WorkspaceIntegrationQueryRow | null;
    connecting: boolean;
    onConnect: () => void;
    onRequestDisconnect: (row: WorkspaceIntegrationQueryRow) => void;
  }

  const { integration, row, connecting, onConnect, onRequestDisconnect }: Props = $props();

  const Icon = $derived(integration.icon);

  const needsReauthentication = $derived(row !== null && row.refreshFailedAt !== null);

  const connectedSummary = $derived.by(() => {
    if (row === null) return null;

    const connectedOn = formatConnectionDate(new Date(row.createdAt).toISOString());
    const base = row.accountLabel === null ? "Connected" : `Connected as ${row.accountLabel}`;

    return connectedOn === null ? base : `${base} since ${connectedOn}`;
  });

  const problem = $derived.by(() => {
    if (row === null) return null;
    if (row.status === "Suspended") {
      return { chip: "Suspended", detail: "Reinstall to restore access." };
    }
    if (row.status === "Revoked") {
      return { chip: "Revoked", detail: "Reinstall to restore access." };
    }
    if (needsReauthentication) {
      return { chip: "Expired", detail: "Access couldn't be refreshed. Reinstall to restore it." };
    }

    return null;
  });
</script>

<div class="flex items-center gap-3.5 px-4 py-4 sm:px-5">
  <Icon class="size-6 shrink-0" />
  <div class="min-w-0 flex-1">
    <div class="flex min-w-0 items-center gap-2">
      <span class="truncate text-sm font-medium">{integration.title}</span>
      {#if problem !== null}
        <span
          class="shrink-0 rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
        >
          {problem.chip}
        </span>
      {/if}
    </div>
    {#if row === null}
      <p class="mt-0.5 text-[13px] text-muted-foreground">{integration.description}</p>
    {:else if problem !== null}
      <p class="mt-0.5 text-[13px] text-muted-foreground">{problem.detail}</p>
    {:else}
      <p class="mt-0.5 truncate text-[13px] text-muted-foreground">{connectedSummary}</p>
    {/if}
  </div>
  <div class="flex h-8 shrink-0 items-center justify-end gap-2">
    {#if row === null || problem !== null}
      <Button
        variant="outline"
        size="sm"
        class="h-8 rounded-full px-3 text-[13px]"
        disabled={connecting}
        onclick={onConnect}
      >
        {#if connecting}
          <LoaderCircle class="size-3.5 animate-spin" />
          Connecting
        {:else}
          {row === null ? "Install" : "Reinstall"}
        {/if}
      </Button>
    {/if}
    {#if row !== null}
      <Button
        variant="ghost"
        size="sm"
        class="h-8 rounded-full px-3 text-[13px] text-muted-foreground"
        onclick={() => onRequestDisconnect(row)}
      >
        Disconnect
      </Button>
    {/if}
  </div>
</div>
