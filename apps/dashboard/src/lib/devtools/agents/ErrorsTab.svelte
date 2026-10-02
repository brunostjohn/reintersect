<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { AgentErrorKind, AgentErrorPhase } from "@reintersect/database/agentFixtures";
  import {
    AGENT_ERROR_KINDS,
    AGENT_ERROR_PART_ID,
    agentErrorData,
  } from "@reintersect/database/agentFixtures";
  import { Button } from "@reintersect/ui";
  import { agentChatDevTools } from "$lib/devtools/agentChatDevTools.svelte";

  const PHASES: readonly AgentErrorPhase[] = ["retrying", "recovered", "failed"];

  const lastAssistantIndex = (messages: readonly AgentUIMessage[]) =>
    messages.findLastIndex((message) => message.role === "assistant");

  const canInject = $derived.by(() => {
    const { handle } = agentChatDevTools;

    if (handle === null) return false;

    void handle.liveVersion;

    return lastAssistantIndex(handle.chat.messages) !== -1;
  });

  const inject = (kind: AgentErrorKind, phase: AgentErrorPhase) => {
    const { handle } = agentChatDevTools;

    if (handle === null) return;

    const index = lastAssistantIndex(handle.chat.messages);

    if (index === -1) return;

    const part = {
      type: "data-agentError" as const,
      id: AGENT_ERROR_PART_ID,
      data: agentErrorData({ kind, phase }),
    };

    handle.chat.messages = handle.chat.messages.map((message, messageIndex) => {
      if (messageIndex !== index) return message;

      const hasErrorPart = message.parts.some((existing) => existing.type === "data-agentError");
      const parts = hasErrorPart
        ? message.parts.map((existing) => (existing.type === "data-agentError" ? part : existing))
        : [...message.parts, part];

      return { ...message, parts };
    });
  };

  const clear = () => {
    const { handle } = agentChatDevTools;

    if (handle === null) return;

    handle.chat.messages = handle.chat.messages.map((message) => ({
      ...message,
      parts: message.parts.filter((part) => part.type !== "data-agentError"),
    }));
  };
</script>

<div class="flex h-full flex-col gap-4 p-2">
  <div>
    <h3 class="text-md font-medium">Agent error parts</h3>
    <p class="mt-1 max-w-xl text-sm text-muted-foreground">
      Injects a data-agentError part into the newest assistant message of the attached conversation,
      reconciling in place like the worker does. Rendering only — nothing persists.
    </p>
  </div>

  {#if !canInject}
    <p class="text-sm text-muted-foreground">
      Open an agent conversation with at least one assistant message to inject error states.
    </p>
  {:else}
    <div class="flex flex-col gap-2">
      {#each AGENT_ERROR_KINDS as kind (kind)}
        <div class="flex flex-row items-center gap-2">
          <p class="w-44 text-sm">{kind}</p>
          {#each PHASES as phase (phase)}
            <Button variant="outline" onclick={() => inject(kind, phase)}>{phase}</Button>
          {/each}
        </div>
      {/each}
    </div>

    <div>
      <Button variant="outline" class="border-green-500" onclick={clear}>
        Clear injected errors
      </Button>
    </div>
  {/if}
</div>
