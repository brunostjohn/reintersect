import type { ActivitySnoozePreset } from "@reintersect/effect/schema";
import type { WhenPreset } from "@/components/time/types";
import type { ActivitySnoozeChoice } from "./types";
import { m } from "@reintersect/copy/messages";
import { ACTIVITY_SNOOZE_MAX_MS } from "@reintersect/effect/schema";
import { Array } from "effect";
import { WhenSheet } from "@/components/time/WhenSheet";
import { SNOOZE_PRESETS } from "./activityReasons";
import { snoozeChoiceOf } from "./activitySnooze";

const PRESETS: ReadonlyArray<WhenPreset<ActivitySnoozePreset>> = Array.map(
  SNOOZE_PRESETS,
  ({ preset, label }) => ({ key: preset, label: label(), until: null }),
);

export interface ActivitySnoozeSheetProps {
  open: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  onSnooze: (choice: ActivitySnoozeChoice) => void;
}

export const ActivitySnoozeSheet = ({
  open,
  onClose,
  onDismiss,
  onSnooze,
}: ActivitySnoozeSheetProps) => (
  <WhenSheet
    testID="activitySnoozeSheet"
    open={open}
    onClose={onClose}
    onDismiss={onDismiss}
    title={m.activity_snooze()}
    label={m.activity_snooze_input_label()}
    placeholder={m.activity_snooze_input_placeholder()}
    tooFar={m.activity_snooze_too_far()}
    max={ACTIVITY_SNOOZE_MAX_MS}
    presets={PRESETS}
    onPick={(choice) => onSnooze(snoozeChoiceOf(choice))}
  />
);
