<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import MessageSquareDashed from "@lucide/svelte/icons/message-square-dashed";
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";

  interface Props {
    kind: "missing" | "error";
    onretry: () => void;
    onclose: () => void;
  }

  const { kind, onretry, onclose }: Props = $props();
</script>

<div class="relative flex h-full min-h-0 flex-col" data-circle-pane-unavailable={kind}>
  <div class="flex h-12 shrink-0 items-center justify-end px-2">
    <Button
      variant="ghost"
      size="icon"
      class="size-8 rounded-full text-muted-foreground hover:text-foreground"
      aria-label={m.circle_chat_pane_close()}
      onclick={onclose}
    >
      <X class="size-4" />
    </Button>
  </div>

  <div
    class="flex flex-1 flex-col items-center justify-center gap-3 px-8 pb-12 text-center"
    role={kind === "error" ? "alert" : "status"}
  >
    {#if kind === "error"}
      <CircleAlert class="size-5 text-muted-foreground" aria-hidden="true" />
      <p class="max-w-64 text-[13px] leading-5 text-muted-foreground">
        {m.circle_chat_pane_load_failed()}
      </p>
      <Button variant="outline" size="sm" class="h-8 gap-1.5 text-[13px]" onclick={onretry}>
        <RotateCw />
        {m.common_actions_try_again()}
      </Button>
    {:else}
      <MessageSquareDashed class="size-5 text-muted-foreground" aria-hidden="true" />
      <p class="text-[13px] font-medium leading-5 text-foreground">
        {m.circle_chat_pane_missing_title()}
      </p>
      <p class="max-w-64 text-[13px] leading-5 text-muted-foreground">
        {m.circle_chat_pane_missing_body()}
      </p>
    {/if}
  </div>
</div>
