<script lang="ts">
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { ArrowUp } from "@reintersect/ui/icons";
  import { Button, Tooltip } from "@reintersect/ui";
  import { Shortcut } from "$lib/components";

  interface Props {
    reply: NonNullable<ThisPostResult>["comments"][number];
  }

  const { reply }: Props = $props();
</script>

<div class="mt-auto flex items-center gap-2">
  <Tooltip.Root delayDuration={700}>
    <Tooltip.Trigger>
      {#snippet child({ props: tooltipProps })}
        <Button
          {...tooltipProps}
          class="bg-brand-600 hover:bg-brand-700 border-brand-500 hover:border-brand-600 aspect-square h-6 w-6 rounded-full border text-white"
          size="icon"
        >
          <ArrowUp />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content class="flex gap-2">
      <p>Send</p>
      <Shortcut meta enter />
    </Tooltip.Content>
  </Tooltip.Root>
</div>
