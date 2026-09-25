<script lang="ts">
  import type { PersonMuteStateStore, PersonReadStateStore } from "$lib/hooks";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Check from "@lucide/svelte/icons/check";
  import CircleDot from "@lucide/svelte/icons/circle-dot";
  import Link from "@lucide/svelte/icons/link";
  import { m } from "@reintersect/copy/messages";
  import { getPersonPermalink } from "@reintersect/effect/schema";
  import { copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import { FavouriteMenuItems } from "$lib/components/favourites";

  interface Props {
    personId: string;
    readState: PersonReadStateStore;
    muteState: PersonMuteStateStore;
  }

  const { personId, readState, muteState }: Props = $props();

  const copyLink = async () => {
    try {
      await copyTextToClipboard(getPersonPermalink({ origin: window.location.origin, personId }));
      toast.success(m.common_status_link_copied());
    } catch {
      toast.error(m.common_feedback_couldnt_copy_link());
    }
  };
</script>

<FavouriteMenuItems target={{ _tag: "person", personId }} />

<DropdownContextMenu.Item onSelect={copyLink}>
  <Link class="mr-2 size-4" />
  <span>{m.common_actions_copy_link()}</span>
</DropdownContextMenu.Item>

<DropdownContextMenu.Item onSelect={readState.toggle}>
  {#if readState.isUnread}
    <Check class="mr-2 size-4" />
    <span>{m.common_actions_mark_as_read()}</span>
  {:else}
    <CircleDot class="mr-2 size-4" />
    <span>{m.common_actions_mark_as_unread()}</span>
  {/if}
</DropdownContextMenu.Item>

<DropdownContextMenu.Item onSelect={muteState.toggle}>
  {#if muteState.isMuted}
    <Bell class="mr-2 size-4" />
    <span>{m.common_actions_unmute_notifications()}</span>
  {:else}
    <BellOff class="mr-2 size-4" />
    <span>{m.common_actions_mute_notifications()}</span>
  {/if}
</DropdownContextMenu.Item>
