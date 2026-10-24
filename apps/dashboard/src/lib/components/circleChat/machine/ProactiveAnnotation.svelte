<script lang="ts">
  import type {
    ChatMessageRow,
    ProactiveMessage as ProactiveModel,
  } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { setRichContentInteractive } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui/utils";
  import ChatRowFlash from "$lib/components/circleChat/chat/ChatRowFlash.svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { holdsBlock } from "$lib/components/circleChat/chat/chatReferenceHosts.svelte";
  import MessageReferenceHost from "$lib/components/circleChat/chat/MessageReferenceHost.svelte";
  import { useRowInteractive } from "$lib/hooks";
  import AnnotationHook from "./AnnotationHook.svelte";
  import { blurReveal } from "./agreedMotion.svelte";
  import { annotationCitations, proactiveDisplay } from "./machineRows";
  import ProactiveMessage from "./ProactiveMessage.svelte";
  import ProactiveRunAction from "./ProactiveRunAction.svelte";

  interface Props {
    row: ChatMessageRow;
    proactive: ProactiveModel;
    anchor: string | null;
  }

  const { row, proactive, anchor }: Props = $props();

  const interaction = useChatInteraction();

  let element = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => element);
  const live = $derived(
    interactive.ready &&
      interaction.emphasis(row.conversation?.conversationId ?? null) !== "focusDimmed",
  );
  setRichContentInteractive(() => live);

  let unfolded = $state(false);

  const folded = $derived(proactiveDisplay(proactive) === "folded" && !unfolded);
  const hooked = $derived(anchor !== null);
  const citations = $derived(
    annotationCitations({ proactive, anchor, conversation: row.conversation }),
  );
  const runFrom = $derived(proactive.case === "triage" ? row.conversation : null);
</script>

{#snippet runAction()}
  {#if runFrom}
    <ProactiveRunAction text={row.plainText} conversation={runFrom} />
  {/if}
{/snippet}

{#snippet note()}
  <ProactiveMessage
    {proactive}
    {row}
    {citations}
    live={interactive.ready}
    announce
    actions={runFrom === null ? undefined : runAction}
  />
{/snippet}

<div
  class={cn("relative isolate px-4 pb-1", anchor === null ? "pt-2" : "pt-1")}
  data-chat-message={row.messageId}
  data-proactive-annotation=""
  bind:this={element}
>
  <ChatRowFlash />

  <div class={cn("relative ml-11 max-w-xl", hooked && "pl-5")}>
    {#if hooked}
      <AnnotationHook />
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
        {#if holdsBlock(row.content)}
          <MessageReferenceHost
            messageId={row.messageId}
            content={row.content}
            live={live && interaction.surface.kind === "circle"}
          >
            {@render note()}
          </MessageReferenceHost>
        {:else}
          {@render note()}
        {/if}
      </div>
    {/if}
  </div>
</div>
