<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import PlugZap from "@lucide/svelte/icons/plug-zap";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { providerDisplayName } from "$lib/components/ui/settings/parts/agents/providerRow";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    reason: "none" | "stale";
    staleProviders?: readonly ModelProvider[];
  }

  const { reason, staleProviders = [] }: Props = $props();

  const agentNoun = useAgentNoun();

  const staleNames = $derived(staleProviders.map(providerDisplayName));
  const isStale = $derived(reason === "stale");

  const heading = $derived.by(() => {
    if (!isStale) return "No model provider connected";
    const [only] = staleNames;

    return staleNames.length === 1 && only
      ? `${only} needs reconnecting`
      : "Your model providers need reconnecting";
  });

  const body = $derived.by(() => {
    if (!isStale) {
      return `${agentNoun.titlePlural} run on your own Claude or ChatGPT plan. Connect a provider to start a conversation.`;
    }

    return `${staleNames.join(" and ")} rejected your saved credentials, so ${agentNoun.lowerPlural} can't run until you sign in again.`;
  });

  const action = $derived(isStale ? "Reconnect" : "Connect a provider");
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
        {:else}
          <PlugZap class="size-4" />
        {/if}
      </span>
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <p class="text-sm font-medium">{heading}</p>
        <p class="text-muted-foreground text-sm">{body}</p>
      </div>
    </div>
    <Button
      class="shrink-0 self-start @md:self-center"
      variant="outline"
      size="sm"
      href={resolve("/settings/agents")}
    >
      {action}
    </Button>
  </div>
</div>
