<script lang="ts">
  import Mail from "@lucide/svelte/icons/mail";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";

  interface Props {
    pending: boolean;
    onclick: () => void;
  }

  const { pending, onclick }: Props = $props();
</script>

<Button
  variant="ghost"
  size="sm"
  class="h-7 gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground"
  disabled={pending}
  aria-busy={pending}
  {onclick}
>
  {#if pending}
    <CallSpinner />
  {:else}
    <Mail class="size-3.5" />
  {/if}
  <span class="sr-only @[36rem]/recap:not-sr-only">{m.calls_recap_followup_action()}</span>
</Button>
