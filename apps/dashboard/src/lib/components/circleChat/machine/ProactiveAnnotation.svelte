<script lang="ts">
  import type {
    ChatMessageRow,
    ProactiveMessage as ProactiveModel,
  } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import ChatRowFlash from "$lib/components/circleChat/chat/ChatRowFlash.svelte";
  import { useRowInteractive } from "$lib/hooks";
  import { blurReveal } from "./agreedMotion.svelte";
  import { annotationCitations, proactiveDisplay } from "./machineRows";
  import ProactiveMessage from "./ProactiveMessage.svelte";

  interface Props {
    row: ChatMessageRow;
    proactive: ProactiveModel;
    anchor: string | null;
  }

  const { row, proactive, anchor }: Props = $props();

  let element = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => element);

  let unfolded = $state(false);

  const folded = $derived(proactiveDisplay(proactive) === "folded" && !unfolded);
  const hooked = $derived(anchor !== null);
  const citations = $derived(
    annotationCitations({ proactive, anchor, conversation: row.conversation }),
  );
</script>

<div
  class={cn("relative isolate px-4 pb-1", anchor === null ? "pt-2" : "pt-1")}
  data-chat-message={row.messageId}
  data-proactive-annotation=""
  bind:this={element}
>
  <ChatRowFlash />

  <div class={cn("relative ml-11 max-w-xl", hooked && "pl-5")}>
    {#if hooked}
      <span
        aria-hidden="true"
        class="absolute -top-1 left-0 h-3.5 w-3.5 rounded-bl-md border-b-[1.5px] border-l-[1.5px] border-muted-foreground/30"
      ></span>
    {/if}

    {#if folded}
      <button
        type="button"
        class={cn(
          "flex w-full min-w-0 items-center gap-1.5 text-left text-[12px] leading-5 text-muted-foreground transition-colors hover:text-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          "rounded-sm",
        )}
        aria-expanded="false"
        aria-label={m.circle_chat_machine_proactive_show()}
        onclick={() => (unfolded = true)}
        data-proactive-fold=""
      >
        <span class="shrink-0 font-medium">{row.author.name}</span>
        <span aria-hidden="true">·</span>
        <span class="min-w-0 truncate">{row.plainText}</span>
      </button>
    {:else}
      <div in:blurReveal>
        <ProactiveMessage
          {proactive}
          {citations}
          text={row.plainText}
          live={interactive.ready}
          announce
        />
      </div>
    {/if}
  </div>
</div>
