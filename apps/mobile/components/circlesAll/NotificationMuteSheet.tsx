import type { NotificationMuteOnChoice, NotificationMutePreset } from "@reintersect/zero/mutations";
import type { WhenChoice, WhenPreset } from "@/components/time/types";
import { m } from "@reintersect/copy/messages";
import { NOTIFICATION_MUTE_MAX_HORIZON } from "@reintersect/zero/mutations";
import { Array } from "effect";
import { NOTIFICATION_MUTE_PRESETS } from "@/components/notifications/notificationMute";
import { WhenSheet } from "@/components/time/WhenSheet";

const MUTE_PRESETS: ReadonlyArray<WhenPreset<NotificationMutePreset>> = Array.map(
  NOTIFICATION_MUTE_PRESETS,
  ({ label, preset }) => ({ key: preset, label, until: null, separated: preset === "indefinite" }),
);

const muteChoiceOf = (choice: WhenChoice<NotificationMutePreset>): NotificationMuteOnChoice =>
  choice.source === "typed" ? { preset: "custom", until: choice.untilMs } : { preset: choice.key };

export interface NotificationMuteSheetProps {
  readonly open: boolean;
  readonly testID: string;
  readonly onClose: () => void;
  readonly onMute: (choice: NotificationMuteOnChoice) => void;
}

export const NotificationMuteSheet = ({
  open,
  testID,
  onClose,
  onMute,
}: NotificationMuteSheetProps) => (
  <WhenSheet
    testID={testID}
    open={open}
    onClose={onClose}
    title={m.notification_mute_mute()}
    label={m.notification_mute_input_label()}
    placeholder={m.notification_mute_input_placeholder()}
    tooFar={m.notification_mute_too_far()}
    max={NOTIFICATION_MUTE_MAX_HORIZON}
    presets={MUTE_PRESETS}
    onPick={(choice) => onMute(muteChoiceOf(choice))}
  />
);
