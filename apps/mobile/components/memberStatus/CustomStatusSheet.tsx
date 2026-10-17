import type { ActiveCustomStatus } from "@reintersect/effect/schema";
import { useState } from "react";
import { EmojiPickerProvider } from "@/components/emoji/EmojiPickerProvider";
import { GlassSheet } from "@/components/native/GlassSheet";
import { CustomStatusForm } from "./CustomStatusForm";

export interface CustomStatusSheetProps {
  readonly open: boolean;
  readonly status: ActiveCustomStatus | null;
  readonly timeZone: string;
  readonly onClose: () => void;
}

export const CustomStatusSheet = ({ open, status, timeZone, onClose }: CustomStatusSheetProps) => {
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSession(session + 1);
  }

  return (
    <GlassSheet open={open} onClose={onClose} testID="customStatusSheet">
      <EmojiPickerProvider>
        <CustomStatusForm key={session} status={status} timeZone={timeZone} onClose={onClose} />
      </EmojiPickerProvider>
    </GlassSheet>
  );
};
