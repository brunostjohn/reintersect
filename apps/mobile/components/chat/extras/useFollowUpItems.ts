import type { ActivitySnoozePreset } from "@reintersect/effect/schema";
import type { ChatFollowUps } from "@/components/chat/model/surface";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { WhenChoice } from "@/components/time/types";
import { useCallback, useState } from "react";

export interface FollowUpTarget {
  readonly key: number;
  readonly message: ChatMessageRow;
  readonly title: string;
}

export interface FollowUpSheetState {
  readonly target: FollowUpTarget | null;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDismiss: () => void;
  readonly onPick: (choice: WhenChoice<ActivitySnoozePreset>) => void;
}

export interface FollowUpItems {
  readonly remind: (message: ChatMessageRow, title: string) => void;
  readonly sheet: FollowUpSheetState;
}

export const useFollowUpItems = (followUps: Pick<ChatFollowUps, "set">): FollowUpItems => {
  const [target, setTarget] = useState<FollowUpTarget | null>(null);
  const [open, setOpen] = useState(false);
  const shownKey = target?.key;

  const remind = useCallback((message: ChatMessageRow, title: string) => {
    setTarget((current) => ({ key: (current?.key ?? 0) + 1, message, title }));
    setOpen(true);
  }, []);

  const pick = ({ untilMs, source }: WhenChoice<ActivitySnoozePreset>) => {
    if (target === null || untilMs === null) return;

    followUps.set({ message: target.message, dueAt: untilMs, source });
  };

  return {
    remind,
    sheet: {
      target,
      open,
      onClose: () => setOpen(false),
      onDismiss: () => setTarget((current) => (current?.key === shownKey ? null : current)),
      onPick: pick,
    },
  };
};
