<script lang="ts">
  import AudioLines from "@lucide/svelte/icons/audio-lines";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import CircleX from "@lucide/svelte/icons/circle-x";
  import Link from "@lucide/svelte/icons/link";
  import PencilLine from "@lucide/svelte/icons/pencil-line";
  import PhoneOff from "@lucide/svelte/icons/phone-off";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";

  interface Props {
    onCopyLink?: () => void;
    onViewTranscript?: () => void;
    onInvite?: () => void;
    onRename?: () => void;
    onMove?: () => void;
    onCancel?: () => void;
    onEnd?: () => void;
  }

  const { onCopyLink, onViewTranscript, onInvite, onRename, onMove, onCancel, onEnd }: Props =
    $props();

  const callNoun = useCallNoun();

  const hasPrimary = $derived(
    onCopyLink !== undefined ||
      onViewTranscript !== undefined ||
      onInvite !== undefined ||
      onRename !== undefined ||
      onMove !== undefined,
  );
  const hasDestructive = $derived(onCancel !== undefined || onEnd !== undefined);
</script>

<DropdownContextMenu.Content
  mobileAccessibleLabel={m.calls_recap_card_actions_label({ noun: callNoun() })}
>
  {#if onViewTranscript}
    <DropdownContextMenu.Item closeOnSelect deferSelectUntilClosed onSelect={onViewTranscript}>
      <AudioLines class="mr-2 size-4" />
      {m.calls_recap_menu_view_transcript()}
    </DropdownContextMenu.Item>
  {/if}

  {#if onInvite}
    <DropdownContextMenu.Item closeOnSelect deferSelectUntilClosed onSelect={onInvite}>
      <UserPlus class="mr-2 size-4" />
      {m.calls_recap_menu_invite_people()}
    </DropdownContextMenu.Item>
  {/if}

  {#if onRename}
    <DropdownContextMenu.Item closeOnSelect deferSelectUntilClosed onSelect={onRename}>
      <PencilLine class="mr-2 size-4" />
      {m.calls_recap_menu_rename({ noun: callNoun() })}
    </DropdownContextMenu.Item>
  {/if}

  {#if onMove}
    <DropdownContextMenu.Item closeOnSelect deferSelectUntilClosed onSelect={onMove}>
      <CalendarClock class="mr-2 size-4" />
      {m.calls_recap_menu_move({ noun: callNoun() })}
    </DropdownContextMenu.Item>
  {/if}

  {#if onCopyLink}
    <DropdownContextMenu.Item closeOnSelect onSelect={onCopyLink}>
      <Link class="mr-2 size-4" />
      {m.calls_recap_menu_copy_join_link()}
    </DropdownContextMenu.Item>
  {/if}

  {#if hasPrimary && hasDestructive}
    <DropdownContextMenu.Separator />
  {/if}

  {#if onEnd}
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={onEnd}>
      <PhoneOff class="mr-2 size-4" />
      {m.calls_recap_menu_end_for_everyone()}
    </DropdownContextMenu.Item>
  {/if}

  {#if onCancel}
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={onCancel}>
      <CircleX class="mr-2 size-4" />
      {m.calls_recap_menu_cancel_call({ noun: callNoun() })}
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
