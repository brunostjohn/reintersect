<script lang="ts">
  import type { Snippet } from "svelte";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { createAttachmentKey } from "svelte/attachments";
  import { longPress } from "./longPress.ts";
  import { MountWhileOpen } from "./mountWhileOpen.svelte.ts";

  interface Props {
    text: string;
    id?: string;
    trigger: Snippet<[Record<string | symbol, unknown>]>;
  }

  const { text, id, trigger }: Props = $props();

  const tip = new MountWhileOpen();
  const longPressKey = createAttachmentKey();
  const openOnLongPress = longPress(() => {
    tip.open = true;
  });
</script>

<Tooltip.Provider delayDuration={500}>
  <Tooltip.Root
    bind:open={tip.open}
    onOpenChangeComplete={tip.settled}
    disabled={false}
    disableCloseOnTriggerClick
  >
    <Tooltip.Trigger {id}>
      {#snippet child({ props })}
        {@render trigger({ ...props, [longPressKey]: openOnLongPress })}
      {/snippet}
    </Tooltip.Trigger>
    {#if tip.mounted}
      <Tooltip.Content
        side="top"
        class="max-w-[min(20rem,calc(100vw-2rem))] whitespace-normal break-words"
      >
        {text}
      </Tooltip.Content>
    {/if}
  </Tooltip.Root>
</Tooltip.Provider>
