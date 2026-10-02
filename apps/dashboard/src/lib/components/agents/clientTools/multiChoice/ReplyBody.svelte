<script lang="ts">
  import type { MultiChoiceReply } from "./lib";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    choice: MultiChoiceReply;
    replyIndex: number;
  }

  const { choice, replyIndex }: Props = $props();
</script>

<span
  class="bg-muted border border-muted-foreground/20 text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full text-sm tabular-nums"
>
  {replyIndex + 1}
</span>
<span class="min-w-0 flex-1 text-sm leading-6">
  <span class="font-medium">{choice.reply}</span>
  {#if choice.recommended}
    <span
      class="bg-muted dark:bg-muted/60 text-muted-foreground ring-card-foreground/10 mx-0.5 inline-flex items-center rounded-full px-2 py-0.5 align-middle text-xs font-medium ring-1 leading-none"
    >
      {m.agents_multi_choice_recommended()}
    </span>
  {/if}
  <span class="text-muted-foreground">{choice.replySubtitle}</span>
</span>
