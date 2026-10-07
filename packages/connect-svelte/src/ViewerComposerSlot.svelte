<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
  import { m } from "@reintersect/copy/messages";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import { Match } from "effect";
  import ChatPeerGlyph from "./ChatPeerGlyph.svelte";

  interface Props {
    provider: ConnectChatProvider | null;
  }

  const { provider }: Props = $props();

  const line = $derived(
    Match.value(provider).pipe(
      Match.when("slack", () => m.connect_viewer_composer_slack()),
      Match.when("discord", () => m.connect_viewer_composer_discord()),
      Match.orElse(() => m.connect_viewer_composer()),
    ),
  );
</script>

<div
  class="flex items-center gap-3 rounded-3xl border border-dashed border-border px-4 py-3.5"
  data-testid="connect-viewer-composer-slot"
>
  <span
    class="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
    aria-hidden="true"
  >
    {#if provider}
      <ChatPeerGlyph {provider} class="size-4" />
    {:else}
      <ReintersectMark class="h-4 w-auto" />
    {/if}
  </span>
  <p class="min-w-0 text-pretty text-sm text-muted-foreground">{line}</p>
</div>
