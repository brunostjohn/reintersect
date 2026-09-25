<script lang="ts">
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type {
    TerminalSandboxInput,
    TerminalTabRow,
    TerminalTransport,
    TerminalViewAction,
    WakePhase,
  } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { useIsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { mode } from "mode-watcher";
  import { watch } from "runed";
  import { onDestroy, untrack } from "svelte";
  import { on } from "svelte/events";
  import { useZeroQuery } from "$lib/components/zero";
  import { APIClient, eq } from "$lib/effect";
  import { useAgentNoun } from "$lib/preferences";
  import { InteractiveTerminalSession } from "./interactiveTerminalSession.svelte";
  import TerminalKeyBar from "./TerminalKeyBar.svelte";
  import TerminalStatusLine from "./TerminalStatusLine.svelte";
  import TerminalTabEmptyState from "./TerminalTabEmptyState.svelte";
  import { liveTerminalTransport } from "./terminalConnection";
  import { TERMINAL_BACKGROUND_SLEEP_MS, TerminalSleepTimer } from "./terminalSleepTimer";
  import { deriveTerminalView, WAKE_FALLBACK_MS } from "./terminalState";
  import "@xterm/xterm/css/xterm.css";

  interface Props {
    core: Pick<ConversationCore, "conversationId">;
    tab: TerminalTabRow;
    active: boolean;
    focusSignal: number;
    transport?: TerminalTransport;
    onBusy?: (busy: boolean) => void;
  }

  const {
    core,
    tab,
    active,
    focusSignal,
    transport = liveTerminalTransport,
    onBusy,
  }: Props = $props();

  const noun = useAgentNoun();
  const isPhone = useIsPhone();
  const conversationId = $derived(tab.conversationId ?? core.conversationId);
  const sandboxQuery = useZeroQuery(() =>
    conversationId === undefined ? undefined : queries.ai.codingSandbox({ conversationId }),
  );
  const sandboxRow = $derived(sandboxQuery.current);
  const sandboxState = $derived(sandboxRow?.state);
  const wakeFailedAt = $derived(sandboxRow?.wakeFailedAt ?? null);
  const session = untrack(
    () =>
      new InteractiveTerminalSession({
        tabId: tab.id,
        conversationId: () => conversationId,
        sandboxState: () => sandboxState,
        transport,
      }),
  );
  const sleepTimer = new TerminalSleepTimer({
    delayMs: TERMINAL_BACKGROUND_SLEEP_MS,
    onSleep: () => session.stop(),
    onWake: () => session.start(),
  });

  let wakeTimedOut = $state(false);
  let documentVisible = $state(
    typeof document === "undefined" || document.visibilityState !== "hidden",
  );

  const wakeMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (targetConversationId: string) {
        const client = yield* APIClient;

        return yield* client.Chat.codingSandboxWake({ path: { id: targetConversationId } });
      }),
    }),
  );
  const wake = $derived.by((): WakePhase => {
    if (wakeMutation.isPending) return "requesting";
    if (wakeMutation.isError || wakeTimedOut) return "failed";
    if (wakeMutation.isSuccess) return "waking";

    return "idle";
  });

  const sandboxInput = $derived.by((): TerminalSandboxInput => {
    if (sandboxRow === undefined) {
      return sandboxQuery.complete ? { kind: "none" } : { kind: "loading" };
    }

    return {
      kind: "row",
      state: sandboxRow.state,
      wakeFailedAt,
      leaseCommittedAt: sandboxRow.leaseCommittedAt ?? null,
    };
  });
  const view = $derived(
    deriveTerminalView({
      sandbox: sandboxInput,
      connection: session.connection,
      closeReason: session.closeReason,
      exitCode: session.exitCode,
      wake,
      noun: noun.lower,
    }),
  );
  const busy = $derived(view.tag === "retrying");

  const requestWake = () => {
    if (conversationId === undefined) return;

    wakeTimedOut = false;
    wakeMutation.mutate(conversationId);
  };

  const clearWake = () => {
    wakeMutation.reset();
    wakeTimedOut = false;
  };

  const runAction = (action: TerminalViewAction) => {
    if (action.kind === "wake") requestWake();
    else session.restart();
  };

  $effect(() => {
    if (active) session.arm();
    session.setActive(active);
  });

  $effect(() =>
    on(document, "visibilitychange", () => {
      documentVisible = document.visibilityState !== "hidden";
    }),
  );

  $effect(() => {
    const engaged = active && documentVisible;

    untrack(() => sleepTimer.update(engaged));
  });

  watch(
    () => focusSignal,
    () => {
      if (active) session.focus();
    },
    { lazy: true },
  );

  watch(
    () => sandboxState,
    (state) => {
      if (state !== "Stopped") clearWake();
    },
    { lazy: true },
  );

  watch(
    () => wakeFailedAt,
    (failedAt) => {
      if (failedAt !== null) clearWake();
    },
    { lazy: true },
  );

  $effect(() => {
    if (wake !== "waking") return;

    const timer = setTimeout(() => {
      wakeTimedOut = true;
    }, WAKE_FALLBACK_MS);

    return () => clearTimeout(timer);
  });

  $effect(() => {
    void mode.current;

    const frame = requestAnimationFrame(() => session.applyTheme());

    return () => cancelAnimationFrame(frame);
  });

  watch(
    () => busy,
    (next) => onBusy?.(next),
  );

  onDestroy(() => {
    onBusy?.(false);
    sleepTimer.dispose();
    session.dispose();
  });
</script>

{#if view.tag !== "loading"}
  <div class="flex h-full flex-col">
    {#if view.showTerminal}
      <div
        aria-label={m.agents_terminal_tab_label({ title: tab.title })}
        class="interactive-terminal relative min-h-0 flex-1 px-2 pt-2"
        role="application"
      >
        <div {@attach session.attachment} class="h-full w-full"></div>
      </div>

      {#if view.statusLine}
        <TerminalStatusLine action={view.action} message={view.statusLine} onAction={runAction} />
      {/if}

      {#if isPhone.current}
        <TerminalKeyBar disabled={session.connection !== "connected"} terminal={session} />
      {/if}
    {:else}
      <TerminalTabEmptyState onAction={runAction} pending={wakeMutation.isPending} {view} />
    {/if}
  </div>
{/if}

<style>
  /* biome-ignore-all lint/complexity/noImportantStyles: xterm writes these values inline from its theme and its bundled stylesheet */
  .interactive-terminal :global(.xterm) {
    height: 100%;
  }

  .interactive-terminal :global(.xterm .xterm-viewport) {
    background-color: transparent;
  }

  .interactive-terminal :global(.xterm .xterm-scrollable-element) {
    background-color: transparent !important;
  }

  .interactive-terminal :global(.xterm .xterm-scrollable-element > .scrollbar.vertical) {
    width: 10px !important;
  }

  .interactive-terminal :global(.xterm .xterm-scrollable-element > .scrollbar.vertical > .slider) {
    box-sizing: border-box !important;
    width: 10px !important;
    border: 2px solid transparent !important;
    border-radius: 9999px !important;
    background-color: hsl(var(--muted-foreground) / 0.3) !important;
    background-clip: padding-box !important;
  }

  .interactive-terminal
    :global(.xterm .xterm-scrollable-element > .scrollbar.vertical > .slider:hover) {
    background-color: hsl(var(--muted-foreground) / 0.5) !important;
  }

  .interactive-terminal
    :global(.xterm .xterm-scrollable-element > .scrollbar.vertical > .slider.active) {
    background-color: hsl(var(--muted-foreground) / 0.6) !important;
  }
</style>
