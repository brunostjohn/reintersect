<script lang="ts">
  import type { ViewerChatCardView } from "./types";
  import Bot from "@lucide/svelte/icons/bot";
  import Gavel from "@lucide/svelte/icons/gavel";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Match } from "effect";

  interface Props {
    card: ViewerChatCardView;
    class?: string;
  }

  const { card, class: className }: Props = $props();

  const kind = $derived(
    Match.value(card.kind).pipe(
      Match.when("run", () => ({ Icon: Bot, label: m.connect_viewer_chat_card_run() })),
      Match.when("decision", () => ({ Icon: Gavel, label: m.connect_viewer_chat_card_decision() })),
      Match.when("chat", () => ({
        Icon: MessagesSquare,
        label: m.connect_viewer_chat_card_chat(),
      })),
      Match.exhaustive,
    ),
  );
  const state = $derived(
    Match.value(card.state).pipe(
      Match.when("running", () => m.connect_viewer_chat_card_running()),
      Match.when("succeeded", () => m.connect_viewer_chat_card_succeeded()),
      Match.when("failed", () => m.connect_viewer_chat_card_failed()),
      Match.orElse(() => null),
    ),
  );
</script>

<div
  class={cn(
    "flex min-w-0 max-w-xl items-center gap-2 rounded-lg border border-border/70 px-2.5 py-1.5 text-[13px] leading-5",
    className,
  )}
  data-card-kind={card.kind}
  data-testid="connect-viewer-chat-card"
>
  <kind.Icon class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
  <p class="shrink-0 font-medium">{kind.label}</p>
  {#if card.title}
    <p class="min-w-0 truncate text-muted-foreground">{card.title}</p>
  {/if}
  {#if state}
    <p class="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">{state}</p>
  {/if}
</div>
