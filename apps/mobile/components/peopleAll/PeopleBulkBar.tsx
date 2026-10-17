import type { NotificationMutePreset } from "@reintersect/zero/mutations";
import type { NativeMenuItem } from "@/components/native/types";
import type { PersonMuteTarget } from "./PersonMuteSheet";
import type { NamedPeopleSignal } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { NotificationKeys } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { Array } from "effect";
import { Bell, BellOff, Check } from "lucide-react-native";
import { BulkBar, BulkBarButton } from "@/components/circlesAll/BulkBar";
import { customMuteItem } from "@/components/circlesAll/circleMuteMenu";
import { runReportedMutation } from "@/components/circlesAll/reportedMutation";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { NOTIFICATION_MUTE_PRESETS } from "@/components/notifications/notificationMute";
import { captureMobileEvent } from "@/lib/analytics";
import { runMutation } from "@/lib/runMutation";
import { isUnread } from "./personRanking";

export interface PeopleBulkBarProps {
  signals: ReadonlyArray<NamedPeopleSignal>;
  onCustomMute: (target: PersonMuteTarget) => void;
  onDone: () => void;
}

export const PeopleBulkBar = ({ signals, onCustomMute, onDone }: PeopleBulkBarProps) => {
  const z = useZero();
  const empty = signals.length === 0;
  const allMuted = !empty && Array.every(signals, ({ muted }) => muted);

  const unmuteAll = () => {
    Array.forEach(signals, ({ personId }) =>
      runReportedMutation(
        () => z.mutate(mutators.message.unmute({ fromMemberId: personId })),
        m.people_all_bulk_unmute_failed(),
      ),
    );
    captureMobileEvent("people_bulk_action", { action: "unmute", count: signals.length });
    onDone();
  };

  const finishMute = () => {
    captureMobileEvent("people_bulk_action", { action: "mute", count: signals.length });
    onDone();
  };

  const muteAll = (preset: NotificationMutePreset) => {
    Array.forEach(signals, ({ personId }) =>
      runReportedMutation(
        () =>
          z.mutate(
            mutators.message.mute({ fromMemberId: personId, conversationId: createId(), preset }),
          ),
        m.people_all_bulk_mute_failed(),
      ),
    );
    finishMute();
  };

  const markAllRead = () => {
    Array.forEach(Array.filter(signals, isUnread), ({ personId }) => {
      runReportedMutation(
        () => z.mutate(mutators.message.readMessages({ fromMemberId: personId })),
        m.people_all_bulk_mark_read_failed(),
      );
      runMutation(
        z.mutate(
          mutators.notifications.markReadByReadKey({
            readKey: NotificationKeys.conversation(personId),
          }),
        ),
        { silent: true },
      );
    });
    captureMobileEvent("people_bulk_action", { action: "mark_read", count: signals.length });
    onDone();
  };

  const presets = Array.map(
    NOTIFICATION_MUTE_PRESETS,
    (option): NativeMenuItem => ({ label: option.label, onPress: () => muteAll(option.preset) }),
  );
  const custom = customMuteItem(() =>
    onCustomMute({
      personIds: Array.map(signals, ({ personId }) => personId),
      onMuted: finishMute,
    }),
  );
  const muteItems: NativeMenuItem[] = [
    { inline: true, label: "", submenu: [custom] },
    { inline: true, label: "", submenu: presets.slice(0, -1) },
    ...presets.slice(-1),
  ];
  const muteButton = (
    <BulkBarButton icon={BellOff} label={m.people_all_bulk_mute()} disabled={empty} />
  );

  const muteControl = () => {
    if (allMuted) {
      return <BulkBarButton icon={Bell} label={m.people_all_bulk_unmute()} onPress={unmuteAll} />;
    }
    if (empty) return muteButton;

    return (
      <NativeDropdown items={muteItems} label={m.people_all_bulk_mute()}>
        {muteButton}
      </NativeDropdown>
    );
  };

  return (
    <BulkBar
      testID="peopleBulkBar"
      label={m.people_all_bulk_label()}
      selectedLabel={m.people_all_selected({ count: signals.length })}
    >
      {muteControl()}
      <BulkBarButton
        icon={Check}
        label={m.people_all_bulk_mark_read()}
        disabled={!Array.some(signals, isUnread)}
        onPress={markAllRead}
      />
    </BulkBar>
  );
};
