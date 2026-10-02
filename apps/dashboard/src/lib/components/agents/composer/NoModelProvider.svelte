<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { ConversationType } from "@reintersect/database/browser";
  import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
  import type { ModelProviderBlock } from "$lib/components/agents/hooks/useModelProviderGate.svelte";
  import PlugZap from "@lucide/svelte/icons/plug-zap";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { lockedModelProvider } from "@reintersect/effect/schema";
  import { Button } from "@reintersect/ui";
  import { Option } from "effect";
  import { ConnectProviderDialog } from "$lib/components/ui/settings/parts/agents/connect";
  import { providerConnection } from "$lib/components/ui/settings/parts/agents/connect/providerConnection.svelte";
  import { providerDisplayName } from "$lib/components/ui/settings/parts/agents/providerRow";
  import { useAgentNoun } from "$lib/preferences";
  import { agentKindName } from "./agentKind";
  import ModelSelector from "./ModelSelector.svelte";

  interface Props {
    reason: ModelProviderBlock;
    staleProviders?: readonly ModelProvider[];
    requiredProvider?: ModelProvider | null;
    agent?: ConversationType;
    chatId?: string;
    onModelChange?: (
      modelId: string,
      modelVendor: (typeof ModelProviderSchema)["Type"],
      modelReasoningEffort: ReasoningEffort | undefined,
    ) => void;
    isShared?: boolean;
  }

  const {
    reason,
    staleProviders = [],
    requiredProvider = null,
    agent = "reintersect",
    chatId,
    onModelChange = () => {},
    isShared = false,
  }: Props = $props();

  const agentNoun = useAgentNoun();

  let agentConnectionOpen = $state(false);

  const agentProvider = $derived(Option.getOrUndefined(lockedModelProvider(agent)));
  const staleNames = $derived(staleProviders.map(providerDisplayName));
  const isStale = $derived(reason === "stale");
  const isModelGap = $derived(reason === "missingForModel");
  const isAgentGap = $derived(reason === "missingForAgent" && agentProvider !== undefined);

  const heading = $derived.by(() => {
    if (isAgentGap) return m.agents_agent_gate_heading({ agent: agentKindName(agent) });
    if (isModelGap && requiredProvider !== null) {
      return m.agents_no_provider_heading_required({
        provider: providerDisplayName(requiredProvider),
      });
    }
    if (isModelGap) return m.agents_no_provider_heading_model_gap();
    if (!isStale) return m.agents_no_provider_heading_none();

    const [only] = staleNames;

    if (staleNames.length === 1 && only)
      return m.common_feedback_provider_needs_reconnecting({ provider: only });

    return m.agents_no_provider_heading_stale_many();
  });

  const body = $derived.by(() => {
    if (isAgentGap && agentProvider !== undefined) {
      const provider = providerDisplayName(agentProvider);

      return isShared
        ? m.agents_agent_gate_body_shared({ provider })
        : m.agents_agent_gate_body_own({ provider, nounPlural: agentNoun.lowerPlural });
    }
    if (isModelGap) return m.agents_no_provider_body_model_gap();
    if (!isStale && isShared) {
      return m.agents_no_provider_body_shared();
    }
    if (!isStale) {
      return m.agents_no_provider_body_none({ nounTitlePlural: agentNoun.titlePlural });
    }

    return m.circles_execute_blocked_stale({
      providers: staleNames.join(" and "),
      nounPlural: agentNoun.lowerPlural,
    });
  });

  const action = $derived.by(() => {
    if (isStale) return m.common_actions_reconnect();
    if (isAgentGap && agentProvider !== undefined) {
      return m.agents_agent_gate_connect({ provider: providerDisplayName(agentProvider) });
    }

    return m.agents_no_provider_connect_action();
  });

  const openConnection = () => {
    if (agentProvider === undefined) {
      providerConnection.open = true;
      return;
    }

    agentConnectionOpen = true;
  };
</script>

<div
  class="@container border-card-foreground/15 bg-primary-foreground text-primary relative z-10 w-full rounded-3xl border p-4 shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
  role="status"
  data-testid="no-model-provider"
>
  <div class="flex flex-col gap-3 @md:flex-row @md:items-start">
    <div class="flex min-w-0 flex-1 items-start gap-3">
      <span
        class="mt-0.5 shrink-0 rounded-full p-2 {isStale
          ? 'bg-destructive/10 text-destructive'
          : 'bg-muted text-muted-foreground'}"
        aria-hidden="true"
      >
        {#if isStale}
          <TriangleAlert class="size-4" />
        {:else if isModelGap}
          <RefreshCw class="size-4" />
        {:else}
          <PlugZap class="size-4" />
        {/if}
      </span>
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <p class="text-sm font-medium">{heading}</p>
        <p class="text-muted-foreground text-sm">{body}</p>
      </div>
    </div>

    {#if isModelGap && agentProvider === undefined}
      <div class="shrink-0 self-start @md:self-center">
        <ModelSelector {onModelChange} {chatId} />
      </div>
    {:else}
      <Button
        class="shrink-0 self-start @md:self-center border-card-foreground/15 bg-primary-foreground/30 rounded-lg"
        variant="outline"
        size="sm"
        onclick={openConnection}
      >
        {action}
      </Button>
    {/if}
  </div>
</div>

{#if agentProvider !== undefined}
  <ConnectProviderDialog provider={agentProvider} bind:open={agentConnectionOpen} />
{/if}
