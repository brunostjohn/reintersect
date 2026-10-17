import type { FollowUpSheetState } from "./useFollowUpItems";
import { m } from "@reintersect/copy/messages";
import { FOLLOW_UP_MAX_HORIZON } from "@reintersect/zero/mutations";
import { getCalendars } from "expo-localization";
import { useState } from "react";
import { WhenSheet } from "@/components/time/WhenSheet";
import { followUpWhenPresets } from "./followUpTime";

const devicePresets = () =>
  followUpWhenPresets({ now: Date.now(), timeZone: getCalendars()[0]?.timeZone ?? null });

export const FollowUpSheet = ({ target, open, onClose, onDismiss, onPick }: FollowUpSheetState) => {
  const [presets] = useState(devicePresets);

  return (
    <WhenSheet
      testID="followUpSheet"
      open={open && target !== null}
      onClose={onClose}
      onDismiss={onDismiss}
      title={target?.title ?? ""}
      label={m.dm_extras_follow_up_input_label()}
      placeholder={m.dm_extras_follow_up_input_placeholder()}
      tooFar={m.dm_extras_follow_up_too_far()}
      max={FOLLOW_UP_MAX_HORIZON}
      presets={presets}
      onPick={onPick}
    />
  );
};
