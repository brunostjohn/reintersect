import type { ActivityEntry } from "@/components/activity/types";
import type { StatusChip as StatusChipModel } from "@/components/chat/model/types";
import type { DmPerson } from "@/components/dms/types";
import type { StatusView } from "@/lib/presence/types";
import { m } from "@reintersect/copy/messages";
import { memo, useState } from "react";
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { ActivityReasonMark } from "@/components/activity/ActivityGlyphs";
import { reasonText } from "@/components/activity/activityReasons";
import { StatusChip } from "@/components/chat/rows/StatusChip";
import { statusChipLabel } from "@/components/chat/rows/statusChipLabel";
import { useDmWaitingStatus } from "@/components/dms/context/useDmWaitingStatus";
import { HeaderPillText, HeaderTitlePill } from "@/components/native/HeaderTitlePill";
import { PRESENCE_MS, presenceFadeIn, presenceFadeOut } from "@/components/native/presenceMotion";
import { StatusGlyph } from "@/components/profileCard/StatusGlyph";
import { memberDisplayName } from "@/lib/people";
import { usePresence } from "@/lib/presence/context";

const AVATAR_SIZE = 28;
const STATUS_EMOJI_SIZE = 15;

interface PartnerDetailOptions {
  activity: ActivityEntry | undefined;
  waiting: StatusChipModel | null;
  note: string | null;
  waitingAtFirstPaint: boolean;
  reduceMotion: boolean;
  onPressWaiting: (status: StatusChipModel) => void;
}

const partnerDetail = ({
  activity,
  waiting,
  note,
  waitingAtFirstPaint,
  reduceMotion,
  onPressWaiting,
}: PartnerDetailOptions) => {
  if (activity !== undefined) {
    return (
      <HeaderPillText glyph={<ActivityReasonMark entry={activity} />} text={reasonText(activity)} />
    );
  }
  if (waiting !== null) {
    return (
      <Animated.View
        entering={waitingAtFirstPaint ? undefined : presenceFadeIn(reduceMotion, PRESENCE_MS)}
        exiting={presenceFadeOut(reduceMotion)}
        className="min-w-0 shrink"
        testID="dmWaitingChip"
      >
        <StatusChip status={waiting} onPress={onPressWaiting} />
      </Animated.View>
    );
  }
  if (!note) return undefined;

  return <HeaderPillText text={note} />;
};

interface PartnerValueOptions {
  activity: ActivityEntry | undefined;
  waiting: StatusChipModel | null;
  status: StatusView | null;
  note: string | null;
}

const partnerValue = ({ activity, waiting, status, note }: PartnerValueOptions) => {
  const parts = [
    activity === undefined ? null : reasonText(activity),
    waiting === null ? null : statusChipLabel(waiting),
    status === null ? note : m.member_status_sr_label({ status: status.text ?? status.emoji }),
  ].filter((part) => part !== null && part !== "");

  return parts.length > 0 ? parts.join(", ") : undefined;
};

export interface PartnerPillProps {
  partnerId: string;
  person: DmPerson | undefined;
  activity: ActivityEntry | undefined;
  extras: boolean;
  trailingActions: number;
  onPress: () => void;
  onPressWaiting: (status: StatusChipModel) => void;
}

const PartnerPillView = ({
  partnerId,
  person,
  activity,
  extras,
  trailingActions,
  onPress,
  onPressWaiting,
}: PartnerPillProps) => {
  const { status } = usePresence(partnerId);
  const reduceMotion = useReducedMotion();
  const waiting = useDmWaitingStatus({ partnerId, partner: person, enabled: extras });
  const [waitingAtFirstPaint] = useState(waiting !== null);
  const firstName = person?.user?.firstName ?? "";
  const contextTitle = firstName
    ? m.dm_context_title({ name: firstName })
    : m.dm_context_title_unnamed();
  const waitingShown = activity === undefined ? waiting : null;
  const note = status?.text ?? null;
  const noteShown = activity === undefined && waitingShown === null ? note : null;

  return (
    <HeaderTitlePill
      testID="dmPartnerTitle"
      name={person === undefined ? "" : memberDisplayName(person.user)}
      avatar={
        <AvatarWrapper
          memberId={partnerId}
          user={person === undefined ? undefined : (person.user ?? null)}
          presence
          size={AVATAR_SIZE}
          className="size-7"
        />
      }
      nameAccessory={
        status === null ? undefined : (
          <View className="shrink-0" testID="dmPartnerStatus">
            <StatusGlyph emoji={status.emoji} size={STATUS_EMOJI_SIZE} />
          </View>
        )
      }
      detail={partnerDetail({
        activity,
        waiting: waitingShown,
        note: noteShown,
        waitingAtFirstPaint,
        reduceMotion,
        onPressWaiting,
      })}
      onPress={onPress}
      trailingActions={trailingActions}
      accessibilityHint={extras ? contextTitle : undefined}
      accessibilityValue={partnerValue({
        activity,
        waiting: waitingShown,
        status,
        note: noteShown,
      })}
      accessibilityAction={
        waitingShown === null
          ? undefined
          : { label: m.circle_chat_status_why_label(), onPress: () => onPressWaiting(waitingShown) }
      }
    />
  );
};

export const PartnerPill = memo(PartnerPillView);
