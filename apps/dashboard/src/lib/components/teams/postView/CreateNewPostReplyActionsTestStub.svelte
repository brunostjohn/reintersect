<script lang="ts">
  // i18n-ignore-file: unit test host fixture
  interface Props {
    agentAnswered?: boolean;
    canMarkInternal?: boolean;
    canResolve?: boolean;
    counterpart?: { displayName: string };
    internal?: boolean;
    internalLock?: "internal" | "agent" | "mention";
    onSend: () => void;
    readyToSend: boolean;
    resolveDisabled?: boolean;
    resolveLocked?: boolean;
    resolveOnSend?: boolean;
  }

  let {
    agentAnswered = false,
    canMarkInternal = false,
    canResolve = false,
    counterpart,
    internal = $bindable(false),
    internalLock,
    onSend,
    readyToSend,
    resolveDisabled = false,
    resolveLocked = false,
    resolveOnSend = $bindable(false),
  }: Props = $props();
</script>

<button type="button" data-testid="test-send" disabled={!readyToSend} onclick={onSend}>Send</button>
{#if canResolve}
  <button
    type="button"
    data-testid="test-toggle-resolve"
    data-locked={resolveLocked}
    aria-pressed={resolveOnSend}
    disabled={resolveDisabled}
    onclick={() => {
      if (!resolveLocked) resolveOnSend = !resolveOnSend;
    }}
  >
    Toggle resolve
  </button>
{/if}
{#if canMarkInternal}
  <button
    type="button"
    data-testid="test-toggle-internal"
    data-lock={internalLock}
    data-agent-answered={agentAnswered}
    data-counterpart={counterpart?.displayName}
    aria-pressed={internal}
    onclick={() => (internal = !internal)}
  >
    Toggle internal
  </button>
{/if}
