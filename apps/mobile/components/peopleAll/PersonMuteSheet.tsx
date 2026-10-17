import type { NotificationMuteOnChoice } from "@reintersect/zero/mutations";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Array } from "effect";
import { NotificationMuteSheet } from "@/components/circlesAll/NotificationMuteSheet";
import { runReportedMutation } from "@/components/circlesAll/reportedMutation";

export interface PersonMuteTarget {
  readonly personIds: ReadonlyArray<string>;
  readonly onMuted?: () => void;
}

export interface PersonMuteSheetProps {
  target: PersonMuteTarget | null;
  onClose: () => void;
}

export const PersonMuteSheet = ({ target, onClose }: PersonMuteSheetProps) => {
  const z = useZero();

  const mute = (choice: NotificationMuteOnChoice) => {
    if (target === null) return;

    const failed =
      target.personIds.length > 1 ? m.people_all_bulk_mute_failed() : m.people_mute_failed();

    Array.forEach(target.personIds, (personId) =>
      runReportedMutation(
        () =>
          z.mutate(
            mutators.message.mute({
              fromMemberId: personId,
              conversationId: createId(),
              ...choice,
            }),
          ),
        failed,
      ),
    );
    target.onMuted?.();
  };

  return (
    <NotificationMuteSheet
      testID="personMuteSheet"
      open={target !== null}
      onClose={onClose}
      onMute={mute}
    />
  );
};
