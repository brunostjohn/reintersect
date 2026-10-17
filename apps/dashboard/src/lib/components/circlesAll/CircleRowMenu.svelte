<script lang="ts">
  import type { CirclesAllSignal } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, useIsPhone } from "@reintersect/ui";
  import { teamHead, teamMemberReadState } from "@reintersect/zero/helpers";
  import CircleActions from "$lib/components/teams/CircleActions.svelte";
  import {
    useCircleAmbientActivity,
    useCircleNotificationMute,
    useCircleReadState,
  } from "$lib/hooks";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";

  interface Props {
    signal: CirclesAllSignal;
    keepFocus: (event: Event) => void;
    onLeaveRequest: () => void;
  }

  const { signal, keepFocus, onLeaveRequest }: Props = $props();

  const phone = useIsPhone();
  const chatFlag = useCircleChatFlag();
  const membership = $derived(signal.membership);
  const head = $derived(teamHead(signal.team));
  const readState = $derived(teamMemberReadState(membership));
  const chatSurface = $derived(chatFlag.flagValue === true && signal.team.kind === "chat");
  const circleMute = useCircleNotificationMute(() => ({
    member: {
      notificationsMutedAt: membership.notificationsMutedAt,
      notificationsMutedUntil: membership.notificationsMutedUntil,
    },
    teamSlug: signal.team.slug,
  }));
  const ambientActivity = useCircleAmbientActivity(() => ({
    lastSeenActivityId: readState.lastSeenActivityId,
    team: signal.team,
    chat: chatSurface
      ? {
          latestStreamEntryId: head.latestStreamEntryId,
          chatReadEntryId: readState.chatReadEntryId,
        }
      : null,
  }));
  const circleRead = useCircleReadState(() => ({
    isUnread: signal.unreadCount > 0 || ambientActivity.isUnread,
    teamId: signal.teamId,
    chatEntryId: chatSurface ? head.latestStreamEntryId : null,
  }));
</script>

<DropdownContextMenu.Content
  mobileAccessibleLabel={m.circles_actions_label()}
  onCloseAutoFocus={(event) => {
    if (!phone.current) keepFocus(event);
  }}
>
  <CircleActions
    slug={signal.team.slug}
    {circleMute}
    {circleRead}
    notificationMode={membership.notificationMode}
    {onLeaveRequest}
  />
</DropdownContextMenu.Content>
