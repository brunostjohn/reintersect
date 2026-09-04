<script lang="ts">
  import { cn } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import { Array, Effect, Option } from "effect";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import {
    connectionsInScope,
    connectionsQueryKey,
    useScopedConnections,
  } from "$lib/components/connections";
  import { ConnectorTile, suggestionsForFlow } from "$lib/components/onboarding/connectors";
  import {
    GithubRepositories,
    IntegrationConnectRow,
    useIntegrationConnect,
  } from "$lib/components/onboarding/integrations";
  import OnboardingShell from "$lib/components/onboarding/OnboardingShell.svelte";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { useOnboardingFlow } from "$lib/components/onboarding/useOnboardingFlow.svelte";
  import { useSetupSkip } from "$lib/components/setup";
  import { ConnectionsRPCClient, eq } from "$lib/effect";
  import { useAgentNoun } from "$lib/preferences";

  const flow = useOnboardingFlow();
  const agentNoun = useAgentNoun();
  const auth = useAuthContext();
  const github = useIntegrationConnect("Github");
  const setupSkip = useSetupSkip();

  const isOwner = $derived(flow.flow === "owner");
  const scope = $derived(isOwner ? ("workspace" as const) : ("member" as const));

  // svelte-ignore state_referenced_locally
  const scoped = useScopedConnections(scope);

  const connectionsQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: connectionsQueryKey(auth.memberId),
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* ConnectionsRPCClient;

        return yield* client.ListConnections();
      }),
    }),
  );

  const suggestions = $derived(suggestionsForFlow(flow.flow));
  const description = $derived(
    isOwner
      ? `Connect the apps your people already use. ${agentNoun.titlePlural} can read from them and act in them.`
      : `Connect the apps you already use. Your ${agentNoun.lowerPlural} can then work in them with you.`,
  );
  const connectorsTagline = $derived(`Apps your ${agentNoun.lowerPlural} can act in`);
  const browseHref = $derived(
    isOwner
      ? resolve("/settings/workspace/agents/connectors/add")
      : resolve("/settings/agents/connectors/add"),
  );

  const connections = $derived([
    ...connectionsInScope(connectionsQuery.data ?? [], scope),
    ...scoped.owned,
    ...scoped.workspaceIntegrations,
  ]);

  const activeConnection = (slug: string) =>
    Array.findFirst(
      connections,
      (connection) => connection.toolkitSlug === slug && connection.status === "ACTIVE",
    ).pipe(Option.getOrUndefined);

  const skip = () => {
    setupSkip.skip(isOwner ? ["integrations", "connectors"] : ["connectors"]);
    void flow.skip();
  };
</script>

<OnboardingShell title="Connect your tools" {description}>
  {#if isOwner}
    <section class="flex flex-col gap-3">
      <div class="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
        <h2 class="text-sm font-medium">Integrations</h2>
        <p class="text-[13px] text-muted-foreground">Code and issues, wired into conversations</p>
      </div>
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        <IntegrationConnectRow provider="Github" />
        <div class="border-t border-border/70"></div>
        <IntegrationConnectRow provider="Linear" />
      </div>
      {#if github.connected !== null}
        <GithubRepositories />
      {/if}
    </section>
  {/if}

  <section id="connectors" class={cn("flex flex-col gap-3", isOwner && "mt-6")}>
    <div class="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
      <h2 class="text-sm font-medium">Connectors</h2>
      <p class="text-[13px] text-muted-foreground">{connectorsTagline}</p>
    </div>
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {#each suggestions as toolkit (toolkit.slug)}
        <ConnectorTile
          {toolkit}
          connectionScope={scope}
          connection={activeConnection(toolkit.slug)}
        />
      {/each}
    </div>
    <a
      href={browseHref}
      class="inline-flex self-start text-[13px] text-muted-foreground transition-colors hover:text-foreground"
      onclick={() => analytics.capture("onboarding_browse_connectors_clicked", { scope })}
    >
      Browse all connectors
    </a>
  </section>

  <StepActions primaryLabel="Continue" onPrimary={() => flow.continue()} skippable onSkip={skip} />
</OnboardingShell>
