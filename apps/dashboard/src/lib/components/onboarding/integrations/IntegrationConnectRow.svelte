<script lang="ts">
  import type { IntegrationProviderValue } from "@reintersect/backend/schema";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import { integrationProviderLabel } from "@reintersect/effect/schema";
  import { Button, syncShimmerPhase } from "@reintersect/ui";
  import { Array, Match, Option } from "effect";
  import { WORKSPACE_INTEGRATIONS } from "$lib/components/ui/settings/parts/organisation/integrations/definitions";
  import { useIntegrationConnect } from "./useIntegrationConnect.svelte";

  interface Props {
    provider: IntegrationProviderValue;
  }

  const { provider }: Props = $props();

  // svelte-ignore state_referenced_locally
  const connect = useIntegrationConnect(provider);
  const label = $derived(integrationProviderLabel(provider));
  const definition = $derived(
    Array.findFirst(WORKSPACE_INTEGRATIONS, (candidate) => candidate.provider === provider),
  );
  const connectedLabel = $derived(
    Option.fromNullable(connect.connected?.accountLabel).pipe(
      Option.match({
        onNone: () => "Connected",
        onSome: (accountLabel) => `Connected as ${accountLabel}`,
      }),
    ),
  );
  const secondaryOverride = $derived(
    Match.value(connect.phase).pipe(
      Match.when("waiting", () => Option.some("Finish in the other tab.")),
      Match.when("failed", () => Option.some(`Couldn't reach ${label}. Try again.`)),
      Match.orElse(() => Option.none<string>()),
    ),
  );
</script>

{#if Option.isSome(definition)}
  {@const { title, description, icon: Icon } = definition.value}
  {@const secondary = Option.getOrElse(secondaryOverride, () => description)}
  <div class="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">
    <Icon class="size-5 shrink-0" />
    <div class="min-w-0 flex-1">
      <p class="text-sm font-medium">{title}</p>
      <p class="mt-0.5 text-[13px] leading-snug text-muted-foreground">{secondary}</p>
    </div>

    <div class="flex shrink-0 flex-col items-end gap-1.5">
      {#if connect.connected !== null}
        <p class="flex max-w-[11rem] items-center gap-1.5 text-[13px] text-muted-foreground">
          <CircleCheck class="size-3.5 shrink-0" />
          <span class="truncate">{connectedLabel}</span>
        </p>
      {:else if connect.phase === "waiting"}
        <p class="shimmer text-[13px] text-muted-foreground" {@attach syncShimmerPhase}>
          Waiting for {label}
        </p>
        {#if connect.popupBlocked && connect.authorizeUrl !== null}
          <Button
            variant="outline"
            size="sm"
            class="h-8 px-3 text-[13px]"
            href={connect.authorizeUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open {label}
          </Button>
        {/if}
        <Button
          variant="ghost"
          size="sm"
          class="h-8 px-2 text-[13px] text-muted-foreground"
          onclick={() => void connect.begin()}
        >
          Try again
        </Button>
      {:else}
        <Button
          variant="outline"
          size="sm"
          class="h-8 px-3 text-[13px]"
          onclick={() => void connect.begin()}
        >
          Connect
        </Button>
      {/if}
    </div>
  </div>
{/if}
