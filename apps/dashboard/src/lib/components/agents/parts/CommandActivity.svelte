<script lang="ts">
  import type { CodingToolPart, CommandOutput, CommandStatus } from "./codingActivity";
  import type { CodingLabelSegment } from "./codingLabels";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import { m } from "@reintersect/copy/messages";
  import { untrack } from "svelte";
  import { API_URL } from "$lib/constants";
  import { productHeaders } from "$lib/product";
  import ChainStep from "./ChainStep.svelte";
  import CommandStatusLine from "./CommandStatusLine.svelte";
  import {
    formatElapsed,
    getCodingToolError,
    getCommandOutput,
    getCommandStatusPresentation,
    isCommandRunning,
    resolveCommandOutput,
  } from "./codingActivity";
  import { getCodingActivityLabelParts, subjectSegment, textSegment } from "./codingLabels";
  import PartActivity from "./PartActivity.svelte";
  import { ELLIPSIS } from "./sentence";
  import TerminalOutput from "./TerminalOutput.svelte";

  interface Props {
    part: CodingToolPart;
    isLast: boolean;
    shimmer: boolean;
    onStop?: (commandId: string) => void;
    onSendInput?: (commandId: string) => void;
    conversationId?: string;
  }

  interface OutputPage {
    chunks: NonNullable<CommandOutput["outputChunks"]>;
    cursor: number;
    hasMore: boolean;
  }

  const fetchOutputPage = async (options: {
    conversationId: string;
    commandId: string;
    cursor: number;
  }) => {
    const response = await fetch(
      `${API_URL}/chat/${encodeURIComponent(options.conversationId)}/commands/${encodeURIComponent(options.commandId)}/output?afterCursor=${options.cursor}`,
      { credentials: "include", headers: productHeaders() },
    );

    return response.ok ? ((await response.json()) as OutputPage) : undefined;
  };

  const { part, isLast, shimmer, onStop, onSendInput, conversationId }: Props = $props();

  const initialOutput = $derived(getCommandOutput(part));
  let seenCommandId = $state<string>();
  let liveOutput = $state<CommandOutput>();
  let loadedChunks = $state<NonNullable<CommandOutput["outputChunks"]>>([]);
  const output = $derived(resolveCommandOutput(initialOutput, liveOutput));
  const outputText = $derived.by(() => {
    if (loadedChunks.length > 0) return "";
    if (output?.output) return output.output;
    if (output?.head && output.tail) {
      return `${output.head}\n${m.agents_activity_command_output_omitted()}\n${output.tail}`;
    }

    return `${output?.head ?? ""}${output?.tail ?? ""}`;
  });
  const running = $derived(output !== undefined && isCommandRunning(output.status));
  const streamCommandId = $derived(
    initialOutput && isCommandRunning(initialOutput.status) ? initialOutput.commandId : undefined,
  );
  const launchError = $derived(
    output === undefined && part.state === "output-error" ? getCodingToolError(part) : undefined,
  );
  const launchErrorText = $derived(
    output === undefined && part.state === "output-error" ? part.errorText : undefined,
  );
  const launchErrorReference = $derived(
    launchError === undefined
      ? undefined
      : [launchError.code, launchError.correlationId].filter(Boolean).join(" · "),
  );

  let nowMs = $state(Date.now());
  let commandInput = $state("");
  let controlError = $state<string>();
  let inputOpen = $state(false);
  let userExpanded = $state<boolean | null>(null);
  const open = $derived(userExpanded ?? false);

  const downloadOutput = () => {
    if (!output) return;

    const text =
      loadedChunks.length > 0 ? loadedChunks.map(({ content }) => content).join("") : outputText;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `command-${output.commandId}.log`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const commandStatus = (status: string): CommandStatus => {
    switch (status) {
      case "Completed":
        return "completed";
      case "Failed":
        return "failed";
      case "Cancelled":
        return "cancelled";
      case "TimedOut":
        return "timedOut";
      case "OutputLimitExceeded":
        return "outputLimitExceeded";
      case "Lost":
        return "lost";
      case "Queued":
        return "queued";
      default:
        return "running";
    }
  };

  $effect(() => {
    if (!initialOutput || initialOutput.commandId === untrack(() => seenCommandId)) return;

    seenCommandId = initialOutput.commandId;
    liveOutput = undefined;
    loadedChunks = initialOutput.outputChunks ?? [];
  });

  $effect(() => {
    const commandId = streamCommandId;
    if (!(conversationId && commandId)) return;

    const source = new EventSource(
      `${API_URL}/chat/${encodeURIComponent(conversationId)}/commands/${encodeURIComponent(commandId)}/stream`,
      { withCredentials: true },
    );
    source.onmessage = ({ data }) => {
      const next = JSON.parse(data) as CommandOutput & { status: string };
      const status = commandStatus(next.status);
      liveOutput = { ...next, outputChunks: loadedChunks, status };
      if (!isCommandRunning(status)) source.close();
    };

    return () => source.close();
  });

  $effect(() => {
    const commandId = output?.commandId;
    const shouldPoll = running;
    if (!(open && conversationId && commandId)) return;

    let active = true;
    let loading = false;
    let cursor = untrack(() => loadedChunks.at(-1)?.cursor ?? 0);
    const appendFreshChunks = (chunks: NonNullable<CommandOutput["outputChunks"]>) => {
      const known = new Set(loadedChunks.map((chunk) => chunk.cursor));
      const fresh = chunks.filter((chunk) => !known.has(chunk.cursor));

      if (fresh.length > 0) loadedChunks = [...loadedChunks, ...fresh];
    };
    const load = async () => {
      if (loading) return;
      loading = true;

      try {
        do {
          const page = await fetchOutputPage({ conversationId, commandId, cursor });
          if (!(page && active)) return;

          appendFreshChunks(page.chunks);
          ({ cursor } = page);
          if (!page.hasMore) return;
        } while (active);
      } catch {
        return;
      } finally {
        loading = false;
      }
    };

    void load();
    const timer = shouldPoll ? setInterval(() => void load(), 1000) : undefined;

    return () => {
      active = false;
      if (timer !== undefined) clearInterval(timer);
    };
  });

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

  $effect(() => {
    if (!running) return;

    const timer = setInterval(() => (nowMs = Date.now()), 1000);

    return () => clearInterval(timer);
  });

  const elapsedMs = $derived.by(() => {
    if (!output) return 0;

    const startedAt = Date.parse(output.startedAt);
    const finishedAt = output.finishedAt ? Date.parse(output.finishedAt) : undefined;

    if (!Number.isFinite(startedAt)) return 0;

    return Math.max(0, (finishedAt ?? nowMs) - startedAt);
  });

  const labelParts: CodingLabelSegment[] = $derived.by(() => {
    if (!output) return getCodingActivityLabelParts(part);

    const elapsed = formatElapsed(elapsedMs);

    switch (output.status) {
      case "queued":
      case "running":
        return [
          textSegment(m.agents_activity_command_running_lead()),
          subjectSegment(output.command),
          textSegment(`${m.agents_activity_command_running_for({ elapsed })}${ELLIPSIS}`),
        ];
      case "completed":
        return [
          textSegment(m.agents_activity_command_ran_lead()),
          subjectSegment(output.command),
          textSegment(m.agents_activity_command_ran_in({ elapsed })),
        ];
      case "failed":
        return [
          textSegment(m.agents_activity_command_failed_lead()),
          subjectSegment(output.command),
          textSegment(m.agents_activity_command_after({ elapsed })),
        ];
      case "cancelled":
        return [
          textSegment(m.agents_activity_command_stopped_lead()),
          subjectSegment(output.command),
          textSegment(m.agents_activity_command_after({ elapsed })),
        ];
      case "timedOut":
        return [
          textSegment(m.agents_activity_command_timed_out_lead()),
          subjectSegment(output.command),
          textSegment(m.agents_activity_command_after({ elapsed })),
        ];
      case "lost":
        return [
          textSegment(m.agents_activity_command_lost_lead()),
          subjectSegment(output.command),
          textSegment(m.agents_activity_command_after({ elapsed })),
        ];
      case "outputLimitExceeded":
        return [
          textSegment(m.agents_activity_command_stopped_lead()),
          subjectSegment(output.command),
          textSegment(m.agents_activity_command_after_output_limit()),
        ];
    }
  });

  const statusPresentation = $derived(output ? getCommandStatusPresentation(output) : undefined);
  const activity = $derived({
    icon: { type: part.state === "output-error" && !output ? "alert" : "terminal" } as const,
    label: labelParts.map(({ text }) => text).join(""),
    labelParts,
  });
  const hasDetail = $derived(Boolean(output) || Boolean(launchErrorText));
</script>

{#snippet detail()}
  {#if output}
    <div
      class="overflow-hidden rounded-lg border border-white/10 bg-zinc-900 text-zinc-100"
      data-command-id={output.commandId}
      data-command-status={output.status}
    >
      <div class="flex items-start justify-between gap-3 px-3 pt-2">
        <span class="min-w-0 truncate font-mono text-[11px] text-zinc-500">
          {output.cwd ?? m.agents_activity_command_workspace_root()}
        </span>
        <span class="flex shrink-0 items-center gap-1.5 text-[11px] text-zinc-400 tabular-nums">
          {#if running}
            <span class="bg-brand-400 size-1.5 rounded-full motion-safe:animate-pulse"></span>
          {/if}
          {formatElapsed(elapsedMs)}
        </span>
      </div>

      <code
        class="block border-b border-white/10 px-3 py-2 font-mono text-xs leading-5 break-words whitespace-pre-wrap"
      >
        $ {output.command}
      </code>

      {#if loadedChunks.length > 0}
        <TerminalOutput chunks={loadedChunks} />
      {:else if outputText}
        <TerminalOutput output={outputText} />
      {:else if running}
        <p class="px-3 py-2 font-mono text-xs text-zinc-500">
          {m.agents_activity_command_waiting_for_output()}
        </p>
      {:else}
        <p class="px-3 py-2 font-mono text-xs text-zinc-500">
          {m.agents_activity_command_no_output()}
        </p>
      {/if}

      {#if (output.modelOutputTruncated && !conversationId) || (running && (conversationId || onStop || onSendInput))}
        <div
          class="flex flex-wrap items-center gap-2 border-t border-white/10 px-3 py-2 text-[11px]"
        >
          {#if output.modelOutputTruncated && !conversationId}
            <span class="text-zinc-500">{m.agents_activity_command_output_truncated()}</span>
          {/if}
          {#if running && (conversationId || onSendInput)}
            <button
              type="button"
              class="ml-auto text-zinc-300 hover:text-white"
              onclick={() => openInput(output.commandId)}
            >
              {m.agents_activity_command_send_input()}
            </button>
          {/if}
          {#if running && (conversationId || onStop)}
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
            class="min-w-0 flex-1 rounded border border-white/15 bg-black px-2 py-1 text-xs text-white outline-none focus:border-white/30"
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
            {m.agents_activity_command_download()}
          </button>
          <CommandStatusLine presentation={statusPresentation} />
        </div>
      {/if}
    </div>
  {:else if launchErrorText}
    <div
      class="bg-muted/30 rounded-md border px-3 py-2 text-xs"
      data-command-launch-error
      title={launchErrorReference}
    >
      {#if launchError}
        <p class="text-foreground">{launchError.message}</p>
        {#if launchError.suggestedRecovery}
          <p class="text-muted-foreground mt-2">{launchError.suggestedRecovery}</p>
        {/if}
      {:else}
        <p class="text-muted-foreground font-mono break-words whitespace-pre-wrap">
          {launchErrorText}
        </p>
      {/if}
    </div>
  {/if}
{/snippet}

<ChainStep
  {isLast}
  expandable={hasDetail}
  {detail}
  {open}
  onOpenChange={(next) => (userExpanded = next)}
>
  <PartActivity {activity} {shimmer} />
</ChainStep>
