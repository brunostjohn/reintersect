<script lang="ts">
  import type { CommandOutput, CommandOutputChunk } from "./codingActivity";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import { m } from "@reintersect/copy/messages";
  import { API_URL } from "$lib/constants";
  import { productHeaders } from "$lib/product";
  import CommandStatusLine from "./CommandStatusLine.svelte";
  import { formatElapsed, getCommandStatusPresentation, isCommandRunning } from "./codingActivity";
  import TerminalOutput from "./TerminalOutput.svelte";

  interface Props {
    output: CommandOutput;
    chunks: ReadonlyArray<CommandOutputChunk>;
    elapsedMs?: number;
    conversationId?: string;
    onStop?: (commandId: string) => void;
    onSendInput?: (commandId: string) => void;
  }

  const { output, chunks, elapsedMs, conversationId, onStop, onSendInput }: Props = $props();

  let commandInput = $state("");
  let controlError = $state<string>();
  let inputOpen = $state(false);

  const running = $derived(isCommandRunning(output.status));
  const controllable = $derived(running && !output.detached);
  const outputText = $derived.by(() => {
    if (chunks.length > 0) return "";
    if (output.output) return output.output;
    if (output.head && output.tail) {
      return `${output.head}\n${m.agents_activity_command_output_omitted()}\n${output.tail}`;
    }

    return `${output.head ?? ""}${output.tail ?? ""}`;
  });
  const statusPresentation = $derived(getCommandStatusPresentation(output));

  const downloadOutput = () => {
    const text = chunks.length > 0 ? chunks.map(({ content }) => content).join("") : outputText;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `command-${output.commandId}.log`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const stopCommand = async (commandId: string) => {
    if (onStop) return onStop(commandId);
    if (!conversationId) return;

    try {
      const response = await fetch(
        `${API_URL}/chat/${encodeURIComponent(conversationId)}/commands/${encodeURIComponent(commandId)}/stop`,
        { method: "POST", credentials: "include", headers: productHeaders() },
      );
      controlError = response.ok ? undefined : m.agents_activity_command_stop_failed();
    } catch {
      controlError = m.agents_activity_command_stop_failed();
    }
  };

  const openInput = (commandId: string) => {
    if (onSendInput) return onSendInput(commandId);

    inputOpen = true;
  };

  const sendInput = async (commandId: string) => {
    if (!(conversationId && commandInput)) return;

    const input = `${commandInput}\n`;

    try {
      const response = await fetch(
        `${API_URL}/chat/${encodeURIComponent(conversationId)}/commands/${encodeURIComponent(commandId)}/input`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", ...productHeaders() },
          body: JSON.stringify({ input }),
        },
      );
      controlError = response.ok ? undefined : m.agents_activity_command_input_failed();
      if (response.ok) {
        commandInput = "";
        inputOpen = false;
      }
    } catch {
      controlError = m.agents_activity_command_input_failed();
    }
  };
</script>

<div
  class="overflow-hidden rounded-lg border border-white/10 bg-zinc-900 text-zinc-100"
  data-command-id={output.commandId}
  data-command-status={output.status}
>
  <div class="flex items-start justify-between gap-3 px-3 pt-2">
    <span class="min-w-0 font-mono text-[11px] break-all text-zinc-400" title={output.cwd}>
      {output.cwd ?? m.agents_activity_command_workspace_root()}
    </span>
    <span class="flex shrink-0 items-center gap-1.5 text-[11px] text-zinc-400 tabular-nums">
      {#if running}
        <span class="bg-brand-400 size-1.5 rounded-full motion-safe:animate-pulse"></span>
      {/if}
      {#if elapsedMs !== undefined}
        {formatElapsed(elapsedMs)}
      {/if}
    </span>
  </div>

  <code
    class="block border-b border-white/10 px-3 py-2 font-mono text-xs leading-5 break-words whitespace-pre-wrap"
  >
    $ {output.command}
  </code>

  {#if chunks.length > 0}
    <TerminalOutput {chunks} />
  {:else if outputText}
    <TerminalOutput output={outputText} />
  {:else if running}
    <p class="px-3 py-2 font-mono text-xs text-zinc-400">
      {m.agents_activity_command_waiting_for_output()}
    </p>
  {:else}
    <p class="px-3 py-2 font-mono text-xs text-zinc-400">
      {m.agents_activity_command_no_output()}
    </p>
  {/if}

  {#if (output.modelOutputTruncated && !conversationId) || (controllable && (conversationId || onStop || onSendInput))}
    <div class="flex flex-wrap items-center gap-2 border-t border-white/10 px-3 py-2 text-[11px]">
      {#if output.modelOutputTruncated && !conversationId}
        <span class="text-zinc-400">{m.agents_activity_command_output_truncated()}</span>
      {/if}
      {#if controllable && (conversationId || onSendInput)}
        <button
          type="button"
          class="ml-auto text-zinc-300 hover:text-white"
          onclick={() => openInput(output.commandId)}
        >
          {m.agents_activity_command_send_input()}
        </button>
      {/if}
      {#if controllable && (conversationId || onStop)}
        <button
          type="button"
          class="text-red-300 hover:text-red-200"
          onclick={() => stopCommand(output.commandId)}
        >
          {m.common_actions_stop()}
        </button>
      {/if}
    </div>
  {/if}
  {#if inputOpen && conversationId && !onSendInput}
    <form
      class="flex items-center gap-2 border-t border-white/10 px-3 py-2"
      onsubmit={async (event) => {
        event.preventDefault();
        await sendInput(output.commandId);
      }}
    >
      <label class="shrink-0 text-[11px] text-zinc-400" for="command-input-{output.commandId}">
        {m.common_labels_input()}
      </label>
      <input
        id="command-input-{output.commandId}"
        class="min-w-0 flex-1 rounded border border-white/15 bg-black px-2 py-1 text-xs text-white focus:border-white/30"
        placeholder={m.agents_activity_command_input_placeholder()}
        bind:value={commandInput}
      >
      <button
        type="submit"
        class="text-xs text-zinc-300 hover:text-white disabled:text-zinc-600"
        disabled={!commandInput}
      >
        {m.common_actions_send()}
      </button>
    </form>
  {/if}
  {#if controlError}
    <p role="alert" class="border-t border-white/10 px-3 py-2 text-xs text-red-300">
      {controlError}
    </p>
  {/if}

  {#if statusPresentation}
    <div class="flex items-center gap-3 border-t border-white/10 px-3 py-2">
      <button
        type="button"
        class="mr-auto flex shrink-0 items-center gap-1.5 text-[11px] text-zinc-400 transition-colors hover:text-zinc-100"
        onclick={downloadOutput}
      >
        <DownloadIcon class="size-3 shrink-0" />
        {m.agents_activity_command_download_output()}
      </button>
      <CommandStatusLine presentation={statusPresentation} />
    </div>
  {/if}
</div>
