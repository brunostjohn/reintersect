import type { NotificationMutePreset } from "@reintersect/zero/mutations";
import type { NativeMenuItem } from "@/components/native/types";
import type { CircleMuteTarget } from "./CircleMuteSheet";
import type { CirclesAllSignal } from "./types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { teamHead } from "@reintersect/zero/helpers";
import { Array } from "effect";
import { BellOff, Check, LogOut } from "lucide-react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { NOTIFICATION_MUTE_PRESETS } from "@/components/notifications/notificationMute";
import { captureMobileEvent } from "@/lib/analytics";
import { runMutation } from "@/lib/runMutation";
import { BulkBar, BulkBarButton } from "./BulkBar";
import { customMuteItem } from "./circleMuteMenu";
import { runReportedMutation } from "./reportedMutation";
import { useConfirmLeaveCircles } from "./useConfirmLeaveCircles";

export interface CirclesBulkBarProps {
  signals: ReadonlyArray<CirclesAllSignal>;
  chatEnabled: boolean;
  onCustomMute: (target: CircleMuteTarget) => void;
  onDone: () => void;
}

export const CirclesBulkBar = ({
  signals,
  chatEnabled,
  onCustomMute,
  onDone,
}: CirclesBulkBarProps) => {
  const z = useZero();
  const confirmLeave = useConfirmLeaveCircles();
  const empty = signals.length === 0;

  const muted = () => {
    captureMobileEvent("circles_bulk_action", { action: "mute", count: signals.length });
    onDone();
  };

  const muteAll = (preset: NotificationMutePreset) => {
    Array.forEach(signals, ({ team }) =>
      runReportedMutation(
        () => z.mutate(mutators.teamMember.setNotificationMute({ teamSlug: team.slug, preset })),
        m.errors_circle_mute_update_failed(),
      ),
    );
    muted();
  };

  const markAllRead = () => {
    Array.forEach(signals, ({ team }) => {
      runReportedMutation(
        () => z.mutate(mutators.teamMember.markAllActivityRead({ teamId: team.id })),
        m.errors_circle_mark_read_failed(),
      );

      const { latestStreamEntryId } = teamHead(team);

      if (chatEnabled && team.kind === "chat" && latestStreamEntryId !== null) {
        runMutation(
          z.mutate(mutators.circleChat.markRead({ teamId: team.id, entryId: latestStreamEntryId })),
          { silent: true },
        );
      }
    });
    captureMobileEvent("circles_bulk_action", { action: "mark_read", count: signals.length });
    onDone();
  };

  const leaveAll = () =>
    confirmLeave(signals, (count) => {
      captureMobileEvent("circles_bulk_action", { action: "leave", count });
      onDone();
    });

  const presets = Array.map(
    NOTIFICATION_MUTE_PRESETS,
    (option): NativeMenuItem => ({ label: option.label, onPress: () => muteAll(option.preset) }),
  );
  const custom = customMuteItem(() =>
    onCustomMute({ teamSlugs: Array.map(signals, ({ team }) => team.slug), onMuted: muted }),
  );
  const muteItems: NativeMenuItem[] = [
    { inline: true, label: "", submenu: [custom] },
    { inline: true, label: "", submenu: presets.slice(0, -1) },
    ...presets.slice(-1),
  ];
  const muteButton = (
    <BulkBarButton icon={BellOff} label={m.circles_all_bulk_mute()} disabled={empty} />
  );

  return (
    <BulkBar
      testID="circlesBulkBar"
      label={m.circles_all_bulk_label()}
      selectedLabel={m.circles_all_selected({ count: signals.length })}
    >
      {empty ? (
        muteButton
      ) : (
        <NativeDropdown items={muteItems} label={m.circles_all_bulk_mute()}>
          {muteButton}
        </NativeDropdown>
      )}
      <BulkBarButton
        icon={Check}
        label={m.circles_all_bulk_mark_read()}
        disabled={empty}
        onPress={markAllRead}
      />
      <BulkBarButton
        icon={LogOut}
        label={m.circles_all_bulk_leave()}
        disabled={empty}
        destructive
        onPress={leaveAll}
      />
    </BulkBar>
  );
};
