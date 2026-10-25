<script lang="ts">
  import { onDestroy } from "svelte";
  import { captureCommandCopied } from "$lib/analytics/landing-events";
  import Icon from "$lib/components/Icon.svelte";
  import { INTEGRATIONS_COPY } from "$lib/copy/integrations";

  const RESET_MS = 1800;

  const reset = { timer: 0 };

  let copied = $state(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(INTEGRATIONS_COPY.buildCommand);
    } catch {
      return;
    }

    copied = true;
    captureCommandCopied({ surface: "integrations", command: "create_app" });
    clearTimeout(reset.timer);
    reset.timer = window.setTimeout(() => {
      copied = false;
    }, RESET_MS);
  };

  onDestroy(() => clearTimeout(reset.timer));
</script>

<div class="dev-command">
  <code class="dev-command-text">
    <span class="dev-command-prompt" aria-hidden="true">$</span>
    {INTEGRATIONS_COPY.buildCommand}
  </code>
  <button
    type="button"
    class="dev-copy"
    aria-label={INTEGRATIONS_COPY.copyCommand}
    data-copied={copied ? "" : undefined}
    onclick={copy}
  >
    <span class="dev-copy-glyph" data-glyph="copy"><Icon id="copy" size={16} /></span>
    <span class="dev-copy-glyph" data-glyph="check"><Icon id="check" size={16} /></span>
  </button>
  <span class="sr-only" aria-live="polite">{copied ? INTEGRATIONS_COPY.commandCopied : ""}</span>
</div>
