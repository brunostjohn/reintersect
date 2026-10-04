<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { BAR_BUTTON_CLASS } from "$lib/components/chatImport/circles/rowStyles";

  interface Props {
    count: number;
    reviewing: boolean;
    onReview: () => void;
    onAcceptAll: () => void;
  }

  const { count, reviewing, onReview, onAcceptAll }: Props = $props();
</script>

<div
  class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-muted/50 px-4 py-2.5"
  role="status"
>
  <p class="min-w-48 flex-1 text-pretty text-[13px] leading-5 tabular-nums">
    {m.chat_import_people_suggestions_found({ count })}
  </p>
  <div class="flex shrink-0 items-center gap-1.5">
    {#if !reviewing}
      <Button variant="ghost" size="sm" class={BAR_BUTTON_CLASS} onclick={onReview}>
        {m.chat_import_people_suggestions_review()}
      </Button>
    {/if}
    <Button
      variant="outline"
      size="sm"
      class={cn(BAR_BUTTON_CLASS, "bg-background")}
      onclick={onAcceptAll}
    >
      {m.chat_import_people_suggestions_accept_all()}
    </Button>
  </div>
</div>
