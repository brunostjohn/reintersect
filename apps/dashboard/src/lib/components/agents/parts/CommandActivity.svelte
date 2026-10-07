<script lang="ts">
  import type { CodingToolPart, CommandOutput, CommandOutputChunk } from "./codingActivity";
  import { Array, Option, Order } from "effect";
  import { untrack } from "svelte";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import { API_URL } from "$lib/constants";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { productHeaders } from "$lib/product";
  import ChainStep from "./ChainStep.svelte";
  import CommandTerminal from "./CommandTerminal.svelte";
  import {
    formatElapsed,
    getCodingToolError,
    getCodingToolPart,
    getCommandOutput,
    isCommandRunning,
    resolveCommandOutput,
  } from "./codingActivity";
  import { getCodingActivityLabelParts } from "./codingLabels";
  import { createCollapsiblePresence } from "./collapsiblePresence.svelte";
  import { commandElapsedMs, commandLabelParts, streamedCommandStatus } from "./commandLabels";
  import { useChainItemDetail, useChainItemDetailPrefetch } from "./itemDetail";
  import PartActivity from "./PartActivity.svelte";
  import StepDetailFailure from "./StepDetailFailure.svelte";
  import StoredOutputState from "./StoredOutputState.svelte";
  import { storedCommandText } from "./storedCommandPreview";

  interface Props {
    part: CodingToolPart;
    partIndex: number;
    isLast: boolean;
    shimmer: boolean;
    onStop?: (commandId: string) => void;
    onSendInput?: (commandId: string) => void;
    conversationId?: string;
    disclosureKey?: string;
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

  const CHUNK_ORDER = Order.mapInput(Order.number, ({ cursor }: CommandOutputChunk) => cursor);

  const mergeChunks = (
    known: CommandOutputChunk[],
    incoming: ReadonlyArray<CommandOutputChunk>,
  ) => {
    const cursors = new Set(known.map(({ cursor }) => cursor));
    const fresh = incoming.filter(({ cursor }) => !cursors.has(cursor));

    return fresh.length === 0 ? known : Array.sort([...known, ...fresh], CHUNK_ORDER);
  };

  const {
    part,
    partIndex,
    isLast,
    shimmer,
    onStop,
    onSendInput,
    conversationId,
    disclosureKey,
  }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);
  const detailIntent = usePrefetchIntent();

  const wantOpen = $derived(disclosure.intent ?? false);
  const detailPresence = createCollapsiblePresence(() => wantOpen);
  const detail = useChainItemDetail(() => ({
    partIndex,
    enabled: wantOpen || detailPresence.present,
  }));

  useChainItemDetailPrefetch(() => ({ partIndex, active: detailIntent.active }));

  const shownPart = $derived(getCodingToolPart(detail.part) ?? part);
  const initialOutput = $derived(getCommandOutput(part));
  let seenCommandId = $state<string>();
  let liveOutput = $state<CommandOutput>();
  let loadedChunks = $state<CommandOutputChunk[]>([]);
  const previewText = $derived(
    Option.getOrUndefined(
      Option.flatMap(Option.fromNullable(detail.stored?.preview), storedCommandText),
    ),
  );
  const commandOutput = $derived(getCommandOutput(shownPart));
  const shownOutput = $derived(
    commandOutput === undefined || previewText === undefined
      ? commandOutput
      : { ...commandOutput, output: previewText },
  );
  const chunks = $derived(mergeChunks(shownOutput?.outputChunks ?? [], loadedChunks));
  const output = $derived(resolveCommandOutput(shownOutput, liveOutput));
  const running = $derived(output !== undefined && isCommandRunning(output.status));
  const detached = $derived(output?.detached === true);
  const streamCommandId = $derived(
    initialOutput && !detached && isCommandRunning(initialOutput.status)
      ? initialOutput.commandId
      : undefined,
  );
  const launchError = $derived(
    output === undefined && shownPart.state === "output-error"
      ? getCodingToolError(shownPart)
      : undefined,
  );
  const launchErrorText = $derived(
    output === undefined && shownPart.state === "output-error" ? shownPart.errorText : undefined,
  );
  const launchErrorReference = $derived(
    launchError === undefined
      ? undefined
      : [launchError.code, launchError.correlationId].filter(Boolean).join(" · "),
  );

  let nowMs = $state(Date.now());
  const detailLoading = $derived(detail.status === "loading");
  const detailFailed = $derived(detail.status === "error");
  const summarized = $derived(detail.stored !== undefined);
  const storedStatus = $derived(wantOpen ? detail.stored?.status : undefined);
  const open = $derived(wantOpen && (summarized || !(detailLoading || detailFailed)));
  const failureShown = $derived(wantOpen && detailFailed && !summarized);

  $effect(() => {
    if (!initialOutput || initialOutput.commandId === untrack(() => seenCommandId)) return;

    seenCommandId = initialOutput.commandId;
    liveOutput = undefined;
    loadedChunks = [];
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
      const status = streamedCommandStatus(next.status);
      liveOutput = { ...next, outputChunks: loadedChunks, status };
      if (!isCommandRunning(status)) source.close();
    };

    return () => source.close();
  });

  $effect(() => {
    const commandId = detached ? undefined : output?.commandId;
    const shouldPoll = running;
    if (!(wantOpen && conversationId && commandId)) return;

    let active = true;
    let loading = false;
    let cursor = untrack(() => chunks.at(-1)?.cursor ?? 0);
    const load = async () => {
      if (loading) return;
      loading = true;

      try {
        do {
          const page = await fetchOutputPage({ conversationId, commandId, cursor });
          if (!(page && active)) return;

          loadedChunks = mergeChunks(loadedChunks, page.chunks);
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

  $effect(() => {
    if (!running) return;

    const timer = setInterval(() => (nowMs = Date.now()), 1000);

    return () => clearInterval(timer);
  });

  const elapsedMs = $derived(output ? commandElapsedMs({ output, nowMs }) : undefined);
  const elapsed = $derived(elapsedMs === undefined ? undefined : formatElapsed(elapsedMs));
  const labelParts = $derived(
    output ? commandLabelParts({ output, elapsed }) : getCodingActivityLabelParts(part),
  );

  const activity = $derived({
    icon: { type: part.state === "output-error" && !output ? "alert" : "terminal" } as const,
    label: labelParts.map(({ text }) => text).join(""),
    labelParts,
    title: output?.command,
  });
  const hasDetail = $derived(Boolean(output) || Boolean(launchErrorText));
</script>

{#snippet detailContent()}
  {#if output}
    <CommandTerminal {output} {chunks} {elapsedMs} {conversationId} {onStop} {onSendInput} />
    {#if storedStatus}
      <StoredOutputState status={storedStatus} onRetry={detail.retry} class="mt-2" />
    {/if}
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
  isLast={isLast && !failureShown}
  expandable={hasDetail}
  detail={detailContent}
  {open}
  onOpenChange={() => disclosure.set(!wantOpen)}
  busy={wantOpen && detailLoading}
  triggerAttachment={detailIntent.attach}
>
  <PartActivity {activity} shimmer={shimmer || storedStatus === "loading"} />
</ChainStep>
<StepDetailFailure failed={failureShown} {isLast} onRetry={detail.retry} />
