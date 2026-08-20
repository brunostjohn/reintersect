<script lang="ts">
  import type { AgentErrorData } from "@reintersect/background-jobs/ai";
  import type { ForcedProviderGate } from "$lib/components/agents/devtoolsSeam.svelte";
  import { Button, Input, Label, Switch } from "@reintersect/ui";
  import { agentChatDevTools } from "$lib/devtools/agentChatDevTools.svelte";

  const GATE_OPTIONS: { value: ForcedProviderGate | null; label: string }[] = [
    { value: null, label: "Off" },
    { value: "none", label: "No provider" },
    { value: "stale", label: "Stale provider" },
    { value: "unblock", label: "Force unblock" },
  ];

  const SIMULATED_TRANSPORT_ERROR: AgentErrorData = {
    kind: "internal",
    phase: "failed",
    provider: null,
    title: "Reintersect couldn't reach the agent",
    detail: "Simulated by the agent devtools. The request never made it through.",
    retryable: true,
  };

  const SIMULATED_LOST_CONNECTION: AgentErrorData = {
    kind: "internal",
    phase: "failed",
    provider: null,
    title: "Lost connection to the agent",
    detail: "Simulated by the agent devtools. The response may still be running on our side.",
    retryable: true,
  };

  const forcedModelEnabled = $derived(agentChatDevTools.forcedModel !== null);

  const toggleForcedModel = (enabled: boolean) => {
    agentChatDevTools.forcedModel = enabled
      ? { modelId: "devtools:scripted", vendor: "AnthropicClaudeCode" }
      : null;
  };

  const numberOrNull = (value: string) => {
    const parsed = Number(value);

    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  };
</script>

<div class="flex h-full flex-col gap-5 p-2">
  <div>
    <h3 class="text-md font-medium">Model provider gate</h3>
    <p class="mt-1 max-w-xl text-sm text-muted-foreground">
      Forces the composer's provider gate regardless of connected credentials.
    </p>
    <div class="mt-2 flex flex-row flex-wrap gap-2">
      {#each GATE_OPTIONS as option (option.label)}
        <Button
          variant="outline"
          class={agentChatDevTools.forcedProviderGate === option.value ? "border-primary" : ""}
          onclick={() => (agentChatDevTools.forcedProviderGate = option.value)}
        >
          {option.label}
        </Button>
      {/each}
    </div>
  </div>

  <div class="flex flex-row items-center gap-3">
    <Switch checked={forcedModelEnabled} onCheckedChange={toggleForcedModel} />
    <div>
      <p class="text-sm font-medium">Force a model selection</p>
      <p class="text-xs text-muted-foreground">
        Enables the composer without any connected provider, for scripted transports.
      </p>
    </div>
  </div>

  <div>
    <h3 class="text-md font-medium">Transport errors</h3>
    <div class="mt-2 flex flex-row flex-wrap gap-2">
      <Button
        variant="outline"
        class="border-red-500"
        onclick={() => (agentChatDevTools.simulatedError = SIMULATED_TRANSPORT_ERROR)}
      >
        Simulate unreachable
      </Button>
      <Button
        variant="outline"
        class="border-yellow-500"
        onclick={() => (agentChatDevTools.simulatedError = SIMULATED_LOST_CONNECTION)}
      >
        Simulate lost connection
      </Button>
      <Button variant="outline" onclick={() => (agentChatDevTools.simulatedError = null)}>
        Clear simulated error
      </Button>
    </div>
  </div>

  <div class="flex flex-row items-center gap-3">
    <Switch bind:checked={agentChatDevTools.forceExhaustedReconnects} />
    <div>
      <p class="text-sm font-medium">Force exhausted reconnects</p>
      <p class="text-xs text-muted-foreground">
        Renders the lost-connection card and settles the turn as if all reconnects failed.
      </p>
    </div>
  </div>

  <div>
    <h3 class="text-md font-medium">Real stream shaping</h3>
    <p class="mt-1 max-w-xl text-sm text-muted-foreground">
      Applies to live worker streams, not scripts. Cutting errors the stream mid-generation.
    </p>
    <div class="mt-2 flex flex-row flex-wrap items-end gap-3">
      <div class="flex flex-col gap-1">
        <Label for="agent-chunk-delay">Chunk delay (ms)</Label>
        <Input
          id="agent-chunk-delay"
          type="number"
          class="w-28"
          value={agentChatDevTools.chunkDelayMs ?? ""}
          oninput={(event) => (agentChatDevTools.chunkDelayMs = numberOrNull(event.currentTarget.value))}
        />
      </div>
      <div class="flex flex-col gap-1">
        <Label for="agent-cut-after">Cut after N chunks</Label>
        <Input
          id="agent-cut-after"
          type="number"
          class="w-28"
          value={agentChatDevTools.cutAfterChunks ?? ""}
          oninput={(event) => (agentChatDevTools.cutAfterChunks = numberOrNull(event.currentTarget.value))}
        />
      </div>
    </div>
  </div>

  <div>
    <Button variant="outline" class="border-green-500" onclick={() => agentChatDevTools.reset()}>
      Reset all overrides
    </Button>
  </div>
</div>
