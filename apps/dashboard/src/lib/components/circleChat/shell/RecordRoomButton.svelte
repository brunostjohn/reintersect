<script lang="ts">
  import Mic from "@lucide/svelte/icons/mic";
  import { m } from "@reintersect/copy/messages";
  import { Button, Tooltip } from "@reintersect/ui";
  import { createHotkey } from "@tanstack/svelte-hotkeys";
  import Shortcut from "$lib/components/Shortcut.svelte";

  interface Props {
    pending: boolean;
    live: boolean;
    onrecord: () => void;
  }

  const { pending, live, onrecord }: Props = $props();

  const label = $derived(live ? m.circle_chat_shell_topbar_join_meeting() : m.calls_room_record());

  createHotkey(
    "Alt+R",
    () => onrecord(),
    () => ({ enabled: !pending }),
  );
</script>

<Tooltip.Root delayDuration={300}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        class="size-11 p-0 text-muted-foreground hover:text-foreground sm:size-8"
        disabled={pending}
        aria-label={label}
        aria-keyshortcuts="Alt+R"
        data-record-room=""
        onclick={onrecord}
      >
        <Mic class="size-[15px]" />
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="flex items-center gap-2">
    <span>{label}</span>
    <Shortcut option keys="R" />
  </Tooltip.Content>
</Tooltip.Root>
