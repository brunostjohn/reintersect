import type { CustomEmojiPickSurface, CustomEmojiSource, EmojiPick } from "./types";
import { GlassSheet } from "@/components/native/GlassSheet";
import { EmojiPicker } from "./EmojiPicker";

export interface EmojiPickerSheetProps {
  open: boolean;
  quote?: string;
  surface?: CustomEmojiPickSurface;
  teamId: string | null;
  addable: boolean;
  onSelect: (pick: EmojiPick) => void;
  onAdd: (source: CustomEmojiSource) => void;
  onClose: () => void;
  onDismiss: () => void;
}

const EMOJI_SHEET_DETENTS = ["medium", "large"] as const;

export const EmojiPickerSheet = ({
  open,
  quote,
  surface,
  teamId,
  addable,
  onSelect,
  onAdd,
  onClose,
  onDismiss,
}: EmojiPickerSheetProps) => (
  <GlassSheet
    open={open}
    onClose={onClose}
    onDismiss={onDismiss}
    detents={EMOJI_SHEET_DETENTS}
    fullBleed
  >
    <EmojiPicker
      quote={quote}
      surface={surface}
      teamId={teamId}
      addable={addable}
      onSelect={onSelect}
      onAdd={onAdd}
    />
  </GlassSheet>
);
