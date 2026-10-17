import type { DmCallButtonModel } from "@/components/calls/dm/DmCallButton";
import type { StatusChip as StatusChipModel } from "@/components/chat/model/types";
import type { DmPerson } from "@/components/dms/types";
import { Stack, useRouter } from "expo-router";
import { memo, useState } from "react";
import { useActivityItemChrome } from "@/components/activity";
import { dmCallToolbarButton, useDmCallButton } from "@/components/calls/dm/DmCallButton";
import { dmMessageInThread } from "@/components/dms/context/contextLinks";
import { DmContextSheet } from "@/components/dms/context/DmContextSheet";
import { DmWaitingWhySheet } from "@/components/dms/context/DmWaitingWhySheet";
import { DMThreadMenu } from "@/components/dms/DMThreadMenu";
import { useProfileCard } from "@/components/profileCard/ProfileCardProvider";
import { useCardSheet } from "@/components/profileCard/useCardSheet";
import { useCircleChatEnabled } from "@/hooks/useCircleChatFlag";
import { captureMobileEvent } from "@/lib/analytics";
import { useMyMemberId } from "@/lib/member";
import { memberDisplayName } from "@/lib/people";
import { redirectUrlToRoute } from "@/lib/routes";
import { PartnerPill } from "./PartnerPill";

const callSlots = (call: DmCallButtonModel) => {
  if (!call.visible) return 0;

  return call.live ? 2 : 1;
};

export interface PartnerHeaderProps {
  partnerId: string;
  person: DmPerson | undefined;
  showMenu: boolean;
  onJumpToMessage: (messageId: string) => void;
}

const PartnerHeaderView = ({
  partnerId,
  person,
  showMenu,
  onJumpToMessage,
}: PartnerHeaderProps) => {
  const router = useRouter();
  const viewerId = useMyMemberId();
  const profileCard = useProfileCard();
  const extras = useCircleChatEnabled() && partnerId !== viewerId;
  const context = useCardSheet<string>();
  const [waiting, setWaiting] = useState<StatusChipModel | null>(null);
  const partnerName = person === undefined ? "" : memberDisplayName(person.user);
  const call = useDmCallButton({ partnerId, partnerName });
  const chrome = useActivityItemChrome();
  const { sheet } = context;
  const menuSlots = showMenu ? 1 + callSlots(call) : 0;
  const trailingActions = chrome.active ? chrome.toolbarItems.length : menuSlots;

  const openPartner = () => {
    if (!extras) {
      profileCard.open({ memberId: partnerId });

      return;
    }

    captureMobileEvent("dm_context_panel_opened", { placement: "drawer" });
    context.open(partnerId);
  };

  const followLink = (href: string) => {
    const messageId = dmMessageInThread(href, partnerId);

    if (messageId !== null) {
      onJumpToMessage(messageId);

      return;
    }

    const route = redirectUrlToRoute(href);
    if (route !== null) router.push(route);
  };

  return (
    <>
      <PartnerPill
        partnerId={partnerId}
        person={person}
        activity={chrome.entry}
        extras={extras}
        trailingActions={trailingActions}
        onPress={openPartner}
        onPressWaiting={setWaiting}
      />
      {chrome.active ? (
        <Stack.Toolbar placement="right">{chrome.toolbarItems}</Stack.Toolbar>
      ) : null}
      {showMenu && !chrome.active ? (
        <DMThreadMenu partnerId={partnerId} leading={dmCallToolbarButton(call)} />
      ) : null}
      {chrome.sheet}
      {sheet === null ? null : (
        <DmContextSheet
          key={sheet.key}
          partnerId={sheet.request}
          open={sheet.open}
          onClose={sheet.onClose}
          onDismiss={sheet.onDismiss}
          onOpenLink={(href) => sheet.closeThen(() => followLink(href))}
        />
      )}
      <DmWaitingWhySheet
        status={waiting}
        onClose={() => setWaiting(null)}
        onJump={onJumpToMessage}
      />
    </>
  );
};

export const PartnerHeader = memo(PartnerHeaderView);
