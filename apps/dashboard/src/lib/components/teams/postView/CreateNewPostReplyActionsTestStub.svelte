<script lang="ts">
  // i18n-ignore-file: unit test host fixture
  interface Props {
    canResolve?: boolean;
    resolveDisabled?: boolean;
    onSend: () => void;
    readyToSend: boolean;
    resolveOnSend?: boolean;
  }

  let {
    canResolve = false,
    resolveDisabled = false,
    onSend,
    readyToSend,
    resolveOnSend = $bindable(false),
  }: Props = $props();
</script>

<button type="button" data-testid="test-send" disabled={!readyToSend} onclick={onSend}>Send</button>
{#if canResolve}
  <button
    type="button"
    data-testid="test-toggle-resolve"
    aria-pressed={resolveOnSend}
    disabled={resolveDisabled}
    onclick={() => (resolveOnSend = !resolveOnSend)}
  >
    Toggle resolve
  </button>
{/if}
