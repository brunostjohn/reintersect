<script lang="ts">
  import type { IntegrationProviderValue } from "@reintersect/backend/schema";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import { m } from "@reintersect/copy/messages";
  import { integrationProviderLabel } from "@reintersect/effect/schema";
  import { Button, syncShimmerPhase } from "@reintersect/ui";
  import { Array, Match, Option } from "effect";
  import { WORKSPACE_INTEGRATIONS } from "$lib/components/ui/settings/parts/organisation/integrations/definitions";
  import { useIntegrationConnect } from "./useIntegrationConnect.svelte";

  interface Props {
    provider: IntegrationProviderValue;
    connectedDetail?: string;
    onsetup?: () => void;
  }

  const { provider, connectedDetail, onsetup }: Props = $props();

  // svelte-ignore state_referenced_locally
  const connect = useIntegrationConnect(provider);
  const label = $derived(integrationProviderLabel(provider));
  const definition = $derived(
    Array.findFirst(WORKSPACE_INTEGRATIONS, (candidate) => candidate.provider === provider),
  );
  const connectedLabel = $derived(
    Option.fromNullable(connect.connected?.accountLabel).pipe(
      Option.filter((accountLabel) => accountLabel !== label),
      Option.match({
        onNone: () => m.common_status_connected(),
        onSome: (accountLabel) => m.onboarding_integration_connected_as({ accountLabel }),
      }),
    ),
  );
  const secondaryOverride = $derived(
    Match.value(connect.phase).pipe(
      Match.when("waiting", () => Option.some(m.onboarding_integration_finish_in_other_tab())),
      Match.when("failed", () => Option.some(m.onboarding_integration_unreachable({ label }))),
      Match.orElse(() => Option.none<string>()),
    ),
  );
  const connectedSecondary = $derived(
    Option.fromNullable(connectedDetail).pipe(Option.filter(() => connect.connected !== null)),
  );

  const start = (auth: "oauth" | "apiKey") => {
    if (auth === "oauth") {
      void connect.begin();
      return;
    }

    if (onsetup !== undefined) connect.openSetup(onsetup);
  };
</script>

{#if Option.isSome(definition)}
  {@const { title, description, icon: Icon, auth } = definition.value}
  {@const secondary = Option.orElse(secondaryOverride, () => connectedSecondary).pipe(
    Option.getOrElse(() => description),
  )}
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
          {m.onboarding_tools_waiting_for({ name: label })}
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
            {m.onboarding_integration_open({ label })}
          </Button>
        {/if}
        <Button
          variant="ghost"
          size="sm"
          class="h-8 px-2 text-[13px] text-muted-foreground"
          onclick={() => void connect.begin()}
        >
          {m.common_actions_try_again()}
        </Button>
      {:else}
        <Button
          variant="outline"
          size="sm"
          class="h-8 px-3 text-[13px]"
          onclick={() => start(auth)}
        >
          {m.common_actions_connect()}
        </Button>
      {/if}
    </div>
  </div>
{/if}
