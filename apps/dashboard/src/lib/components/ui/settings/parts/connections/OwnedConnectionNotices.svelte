<script lang="ts">
  import type { OwnedConnectionRow } from "$lib/components/connections";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { integrationProviderLabel } from "@reintersect/effect/schema";
  import { Button } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    stale: readonly OwnedConnectionRow[];
    reconnectingId: string | null;
    onReconnect: (connection: OwnedConnectionRow) => void;
  }

  const { stale, reconnectingId, onReconnect }: Props = $props();

  const agentNoun = useAgentNoun();
</script>

{#each stale as connection (connection.id)}
  {@const reconnecting = reconnectingId === connection.id}
  <div
    class="mb-3 flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3"
    role="alert"
  >
    <TriangleAlert
      class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
      aria-hidden="true"
    />
    <div class="min-w-0 flex-1">
      <p class="text-[13px] font-medium">
        {m.common_feedback_provider_needs_reconnecting({
          provider: integrationProviderLabel(connection.ownedProvider),
        })}
      </p>
      <p class="mt-0.5 text-[13px] text-muted-foreground">
        {m.settings_agents_connectors_owned_needs_reconnecting_description({
          nounPlural: agentNoun.lowerPlural,
        })}
      </p>
    </div>
    <Button
      variant="outline"
      size="sm"
      class="shrink-0 self-center text-[13px]"
      disabled={reconnecting}
      onclick={() => onReconnect(connection)}
    >
      {#if reconnecting}
        <LoaderCircle class="size-3.5 animate-spin" />
        {m.common_status_reconnecting()}
      {:else}
        {m.common_actions_reconnect()}
      {/if}
    </Button>
  </div>
{/each}
