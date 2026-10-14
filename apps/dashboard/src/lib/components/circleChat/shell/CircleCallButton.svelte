<script lang="ts">
  import type { CircleTopbarCall } from "./types";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { Button, Tooltip } from "@reintersect/ui";

  interface Props {
    call: CircleTopbarCall;
  }

  const { call }: Props = $props();
</script>

<Tooltip.Root delayDuration={300}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        class="size-11 p-0 text-muted-foreground hover:text-foreground sm:size-8"
        disabled={call.pending}
        aria-label={m.calls_action_start()}
        onclick={call.start}
      >
        <Phone class="size-[15px]" />
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content>{m.calls_action_start()}</Tooltip.Content>
</Tooltip.Root>
