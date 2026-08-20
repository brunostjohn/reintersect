<script lang="ts">
  import { Badge, Button, copyTextToClipboard, Switch } from "@reintersect/ui";
  import { agentChatDevTools } from "$lib/devtools/agentChatDevTools.svelte";
  import { recordedToScriptSource } from "$lib/devtools/agents/recordedScript";
  import JSONViewer from "$lib/devtools/JSONViewer.svelte";

  let copied = $state(false);

  const scriptSource = $derived(recordedToScriptSource(agentChatDevTools.recorded));

  const copyScript = async () => {
    if (scriptSource === null) return;

    await copyTextToClipboard(scriptSource);
    copied = true;
    setTimeout(() => (copied = false), 1500);
  };
</script>

<div class="flex h-full flex-col gap-4 p-2">
  <div>
    <h3 class="text-md font-medium">Stream recorder</h3>
    <p class="mt-1 max-w-xl text-sm text-muted-foreground">
      Taps every chunk that reaches the chat — scripted or from a real model — and exports the
      capture as a createChat script for the shared agent fixtures.
    </p>
  </div>

  <div class="flex flex-row items-center gap-3">
    <Switch id="agent-recorder-toggle" bind:checked={agentChatDevTools.recording} />
    <p class="text-sm font-medium">Record incoming chunks</p>
    <Badge variant="secondary">{agentChatDevTools.recorded.length} chunks</Badge>
  </div>

  <div class="flex flex-row flex-wrap gap-2">
    <Button variant="outline" disabled={scriptSource === null} onclick={copyScript}>
      {copied ? "Copied" : "Copy as createChat script"}
    </Button>
    <Button variant="outline" onclick={() => agentChatDevTools.clearRecorded()}>
      Clear capture
    </Button>
  </div>

  {#if scriptSource !== null}
    <pre class="max-h-64 overflow-auto rounded-md border p-3 text-xs"><code>{scriptSource}</code
      ></pre>
  {/if}

  {#if agentChatDevTools.recorded.length > 0}
    <div>
      <p class="mb-1 text-sm font-medium">Raw capture</p>
      <JSONViewer data={agentChatDevTools.recorded} />
    </div>
  {/if}
</div>
