<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type {
    AgentScriptChat,
    AgentScriptKey,
    AgentScriptMessage,
  } from "@reintersect/database/agentFixtures";
  import type { ChatTransport } from "ai";
  import { AGENT_SCRIPTS, scriptRequestTranscript } from "@reintersect/database/agentFixtures";
  import { Button, Input, Label } from "@reintersect/ui";
  import { agentChatDevTools } from "$lib/devtools/agentChatDevTools.svelte";

  const SCRIPT_FALLBACK =
    "The script has no more scripted replies, so this fallback response streamed instead.";

  let delayMs = $state(40);
  let activeScript = $state.raw<{ key: AgentScriptKey; script: AgentScriptChat } | null>(null);

  const activeKey = $derived(agentChatDevTools.scripted?.key ?? null);

  const enable = (key: AgentScriptKey) => {
    const script = AGENT_SCRIPTS[key].build();
    const transport = script.transport({
      delayMs,
      fallback: SCRIPT_FALLBACK,
    }) as unknown as ChatTransport<AgentUIMessage>;

    agentChatDevTools.scripted = {
      key,
      label: AGENT_SCRIPTS[key].label,
      transport,
      align: (messages) => scriptRequestTranscript(script, messages),
    };
    activeScript = { key, script };
  };

  const disable = () => {
    agentChatDevTools.scripted = null;
    activeScript = null;
  };

  const nextScriptedPrompt = $derived.by(() => {
    const { handle } = agentChatDevTools;

    if (activeScript === null || activeScript.key !== activeKey || handle === null) return null;

    void handle.liveVersion;

    const next = activeScript.script.next(handle.chat.messages as unknown as AgentScriptMessage[]);

    return next?.parts.find((part) => part.type === "text")?.text ?? null;
  });
</script>

<div class="flex h-full flex-col gap-4 p-2">
  <div>
    <h3 class="text-md font-medium">Scripted conversations</h3>
    <p class="mt-1 max-w-xl text-sm text-muted-foreground">
      Replaces the chat transport with a deterministic script, so sends stream offline without a
      model or worker. Your user message and the conversation row still persist locally through
      Zero.
    </p>
  </div>

  <div class="flex flex-row flex-wrap items-end gap-2">
    <div class="flex flex-col gap-1">
      <Label for="agent-script-delay">Delta delay (ms)</Label>
      <Input id="agent-script-delay" type="number" class="w-28" bind:value={delayMs} />
    </div>
    <Button variant="outline" disabled={activeKey === null} onclick={disable}>
      Disable script
    </Button>
  </div>

  <div class="flex flex-col gap-2">
    {#each Object.entries(AGENT_SCRIPTS) as [key, script] (key)}
      <button
        type="button"
        class="w-full rounded-md border px-3 py-2 text-left transition-colors duration-300 hover:bg-muted"
        class:bg-muted={activeKey === key}
        onclick={() => enable(key as AgentScriptKey)}
      >
        <p class="text-sm font-medium">{script.label}</p>
        <p class="text-xs text-muted-foreground">{script.description}</p>
      </button>
    {/each}
  </div>

  {#if nextScriptedPrompt !== null}
    <div class="rounded-md border border-dashed p-3">
      <p class="text-xs font-medium text-muted-foreground">Next scripted user turn</p>
      <p class="mt-1 text-sm">{nextScriptedPrompt}</p>
    </div>
  {/if}
</div>
