<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatMessageRow, ProactiveMessage } from "$lib/components/circleChat/types";
  import type { ProactiveCitation as Citation } from "./machineRows";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import ChatMessageBody from "$lib/components/circleChat/quotes/ChatMessageBody.svelte";
  import { plainTextNote, proactiveCitations } from "./machineRows";
  import ProactiveCitation from "./ProactiveCitation.svelte";
  import ProactiveFeedback from "./ProactiveFeedback.svelte";

  type NoteRow = Pick<
    ChatMessageRow,
    "messageId" | "updatedAt" | "content" | "plainText" | "integrationBlocks"
  >;

  interface Props {
    proactive: ProactiveMessage;
    row: NoteRow;
    live: boolean;
    citations?: ReadonlyArray<Citation>;
    announce?: boolean;
    actions?: Snippet;
    class?: string;
  }

  const {
    proactive,
    row,
    live,
    citations: given,
    announce = false,
    actions,
    class: className,
  }: Props = $props();

  const citations = $derived(given ?? proactiveCitations(proactive));
  const richContent = $derived(plainTextNote(row.content) ? null : row.content);
</script>

<div
  class={cn("@container/proactive flow-root min-w-0", className)}
  data-proactive={proactive.case}
>
  {#if actions}
    <div class="float-right -mb-1 -mr-1 -mt-0.5 ml-2 flex items-center gap-0.5">
      {@render actions()}
      <ProactiveFeedback {proactive} />
    </div>
  {:else}
    <ProactiveFeedback {proactive} class="float-right -mb-1 -mr-1 -mt-0.5 ml-2" />
  {/if}

  {#if richContent}
    {#if announce}
      <span class="sr-only">{m.circle_chat_machine_written()}:</span>
    {/if}
    <ChatMessageBody
      messageId={row.messageId}
      content={richContent}
      memoKey={`${row.messageId}:${row.updatedAt}`}
      integrationBlocks={row.integrationBlocks}
      class="min-w-0 break-words text-[13px] text-muted-foreground"
    />
  {:else}
    <MachineText wrap {announce} class="text-[13px] leading-5">{row.plainText}</MachineText>
  {/if}

  {#if citations.length > 0}
    <ul
      class="clear-both mt-1 flex min-w-0 flex-col items-start"
      aria-label={m.circle_chat_machine_proactive_sources()}
    >
      {#each citations as citation (citation.key)}
        <li class="flex min-w-0 max-w-full">
          <ProactiveCitation {citation} {live} />
        </li>
      {/each}
    </ul>
  {/if}
</div>
