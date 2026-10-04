<script lang="ts">
  import Handshake from "@lucide/svelte/icons/handshake";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    workspace: string;
    ondismiss: () => void;
    class?: string;
  }

  const { workspace, ondismiss, class: className }: Props = $props();
</script>

<div
  role="status"
  class={[
    "flex items-start gap-2 rounded-lg border border-border bg-muted/30 py-2 pr-1.5 pl-3 text-sm text-foreground",
    className,
  ]}
  data-testid="connect-welcome-banner"
>
  <Handshake class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
  <p class="min-w-0 flex-1">{m.connect_conversion_welcome({ workspace })}</p>
  <button
    type="button"
    class="-my-0.5 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    aria-label={m.connect_conversion_welcome_dismiss()}
    onclick={ondismiss}
  >
    <X class="size-3.5" aria-hidden="true" />
  </button>
</div>
