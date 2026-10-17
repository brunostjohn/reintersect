import type { NotificationMuteOnChoice } from "@reintersect/zero/mutations";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Array } from "effect";
import { NotificationMuteSheet } from "./NotificationMuteSheet";
import { runReportedMutation } from "./reportedMutation";

export interface CircleMuteTarget {
  readonly teamSlugs: ReadonlyArray<string>;
  readonly onMuted?: () => void;
}

export interface CircleMuteSheetProps {
  target: CircleMuteTarget | null;
  onClose: () => void;
}

export const CircleMuteSheet = ({ target, onClose }: CircleMuteSheetProps) => {
  const z = useZero();

  const mute = (choice: NotificationMuteOnChoice) => {
    if (target === null) return;

    Array.forEach(target.teamSlugs, (teamSlug) =>
      runReportedMutation(
        () => z.mutate(mutators.teamMember.setNotificationMute({ teamSlug, ...choice })),
        m.errors_circle_mute_update_failed(),
      ),
    );
    target.onMuted?.();
  };

  return (
    <NotificationMuteSheet
      testID="circleMuteSheet"
      open={target !== null}
      onClose={onClose}
      onMute={mute}
    />
  );
};
