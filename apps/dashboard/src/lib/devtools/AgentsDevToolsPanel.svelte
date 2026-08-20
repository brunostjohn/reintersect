<script lang="ts">
  import { Badge, Tabs } from "@reintersect/ui";
  import { PersistedState } from "runed";
  import { agentChatDevTools } from "$lib/devtools/agentChatDevTools.svelte";
  import ErrorsTab from "$lib/devtools/agents/ErrorsTab.svelte";
  import InspectorTab from "$lib/devtools/agents/InspectorTab.svelte";
  import RecorderTab from "$lib/devtools/agents/RecorderTab.svelte";
  import ScriptsTab from "$lib/devtools/agents/ScriptsTab.svelte";
  import StateTab from "$lib/devtools/agents/StateTab.svelte";

  const selectedTab = new PersistedState<"scripts" | "state" | "errors" | "inspector" | "recorder">(
    "reintersect::devtools::agentsTab",
    "scripts",
    {
      storage: "session",
    },
  );

  const attached = $derived(agentChatDevTools.handle !== null);
</script>

<div class="flex h-full max-h-full flex-col overflow-hidden">
  <div class="mb-2 flex flex-row items-center gap-2">
    <h2 class="text-lg font-medium">Agents</h2>
    {#if attached}
      <Badge variant="secondary">Conversation attached</Badge>
    {:else}
      <Badge variant="outline">Open an agent conversation to attach</Badge>
    {/if}
    {#if agentChatDevTools.scripted !== null}
      <Badge variant="secondary">Scripted: {agentChatDevTools.scripted.label}</Badge>
    {/if}
  </div>

  <Tabs.Root bind:value={selectedTab.current} class="h-full max-h-full overflow-hidden">
    <Tabs.List>
      <Tabs.Trigger value="scripts">Scripts</Tabs.Trigger>
      <Tabs.Trigger value="state">State</Tabs.Trigger>
      <Tabs.Trigger value="errors">Errors</Tabs.Trigger>
      <Tabs.Trigger value="inspector">Inspector</Tabs.Trigger>
      <Tabs.Trigger value="recorder">Recorder</Tabs.Trigger>
    </Tabs.List>

    <Tabs.Content value="scripts" class="h-full max-h-[500px] overflow-y-auto">
      <ScriptsTab />
    </Tabs.Content>

    <Tabs.Content value="state" class="h-full max-h-[500px] overflow-y-auto">
      <StateTab />
    </Tabs.Content>

    <Tabs.Content value="errors" class="h-full max-h-[500px] overflow-y-auto">
      <ErrorsTab />
    </Tabs.Content>

    <Tabs.Content value="inspector" class="h-full max-h-[500px] overflow-y-auto">
      <InspectorTab />
    </Tabs.Content>

    <Tabs.Content value="recorder" class="h-full max-h-[500px] overflow-y-auto">
      <RecorderTab />
    </Tabs.Content>
  </Tabs.Root>
</div>
