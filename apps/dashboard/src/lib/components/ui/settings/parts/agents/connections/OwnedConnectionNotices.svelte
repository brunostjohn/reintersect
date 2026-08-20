<script lang="ts">
  import type { OwnedConnectionRow } from "$lib/components/connections";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { integrationProviderLabel } from "@reintersect/effect/schema";
  import { Button } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    stale: readonly OwnedConnectionRow[];
    githubNeedsSetup: boolean;
    githubInstallRequested: boolean;
    installUrl: string | null;
    reconnectingId: string | null;
    onReconnect: (connection: OwnedConnectionRow) => void;
  }

  const {
    stale,
    githubNeedsSetup,
    githubInstallRequested,
    installUrl,
    reconnectingId,
    onReconnect,
  }: Props = $props();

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
        {integrationProviderLabel(connection.ownedProvider)}
        needs reconnecting
      </p>
      <p class="mt-0.5 text-[13px] text-muted-foreground">
        We could not refresh its access. Reconnect to keep your {agentNoun.lowerPlural} working with
        it.
      </p>
    </div>
    <Button
      variant="outline"
      size="sm"
      class="shrink-0 text-[13px]"
      disabled={reconnecting}
      onclick={() => onReconnect(connection)}
    >
      {#if reconnecting}
        <LoaderCircle class="size-3.5 animate-spin" />
        Reconnecting
      {:else}
        Reconnect
      {/if}
    </Button>
  </div>
{/each}

{#if githubNeedsSetup}
  <div
    class="mb-3 flex items-start gap-3 rounded-lg border border-border/70 px-4 py-3"
    role="alert"
  >
    <div class="min-w-0 flex-1">
      <p class="text-[13px] font-medium">Finish setting up GitHub</p>
      <p class="mt-0.5 text-[13px] text-muted-foreground">
        {#if githubInstallRequested}
          The GitHub App installation is waiting for an organization owner to approve it. Your
          {agentNoun.lowerPlural}
          cannot see your repositories until they do.
        {:else}
          GitHub is connected, but the app is not installed on any account yet, so it cannot see
          your repositories.
        {/if}
      </p>
    </div>
    {#if installUrl}
      <Button variant="outline" size="sm" class="shrink-0 text-[13px]" href={installUrl}>
        <ExternalLink class="size-3.5" />
        {githubInstallRequested ? "Review request" : "Install"}
      </Button>
    {/if}
  </div>
{/if}
