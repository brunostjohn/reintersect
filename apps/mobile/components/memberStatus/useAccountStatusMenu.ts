import type { MemberPresenceOverride, MemberStatusDuration } from "@reintersect/effect/schema";
import type { WhenChoice } from "@/components/time/types";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { activeCustomStatus } from "@reintersect/effect/schema";
import { memberPresence } from "@reintersect/zero/helpers";
import { useRouter } from "expo-router";
import { useState } from "react";
import { deviceTimeZone } from "@/components/calls/schedule/scheduleCallFields";
import { PROFILE_CARD_SECTION } from "@/components/profileCard/memberProfile";
import { useMe } from "@/hooks/useMe";
import { useMyPresence } from "@/lib/presence/context";
import { accountStatusMenuItems } from "./accountStatusMenu";
import { ONLINE_PRESENCE_ARGS, presetPresenceArgs, whenChoicePresenceArgs } from "./statusTiming";
import { useStatusMutations } from "./useStatusMutations";

export const useAccountStatusMenu = () => {
  const router = useRouter();
  const { me } = useMe();
  const { inMeeting, override } = useMyPresence();
  const mutations = useStatusMutations();
  const [statusOpen, setStatusOpen] = useState(false);
  const [untilTarget, setUntilTarget] = useState<MemberPresenceOverride | null>(null);
  const [untilOpen, setUntilOpen] = useState(false);

  const timeZone = me?.timeZone ?? deviceTimeZone();
  const presence = me === undefined ? undefined : memberPresence(me);
  const customStatus =
    presence === undefined
      ? null
      : activeCustomStatus({
          emoji: presence.customStatusEmoji,
          text: presence.customStatusText,
          until: presence.customStatusUntil,
          now: Date.now(),
        });

  const items = accountStatusMenuItems({
    customStatus,
    inCall: inMeeting,
    override,
    actions: {
      editStatus: () => setStatusOpen(true),
      clearStatus: mutations.clearCustomStatus,
      chooseOnline: () => mutations.setPresenceOverride(ONLINE_PRESENCE_ARGS),
      choosePreset: (choice, duration) =>
        mutations.setPresenceOverride(
          presetPresenceArgs({ override: choice, duration, now: Date.now(), timeZone }),
        ),
      chooseCustom: (choice) => {
        setUntilTarget(choice);
        setUntilOpen(true);
      },
      editProfile: () =>
        router.push({ pathname: "/settings/profile", params: { section: PROFILE_CARD_SECTION } }),
    },
  });

  return {
    label: me?.user ? userDisplayName(me.user) : undefined,
    items,
    sheets: {
      customStatus,
      timeZone,
      statusOpen,
      closeStatus: () => setStatusOpen(false),
      untilTarget,
      untilOpen,
      closeUntil: () => setUntilOpen(false),
      dismissUntil: () => setUntilTarget(null),
      pickUntil: (choice: WhenChoice<MemberStatusDuration>) => {
        if (untilTarget === null) return;

        mutations.setPresenceOverride(whenChoicePresenceArgs(untilTarget, choice));
      },
    },
  };
};
