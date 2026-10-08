import type { Emoji } from "@/lib/emoji/types";
import { EmojiPicker } from "@/components/emoji/EmojiPicker";
import { GlassSheet } from "@/components/native/GlassSheet";

export interface EmojiPickerSheetProps {
  open: boolean;
  quote?: string;
  onSelect: (emoji: Emoji) => void;
  onClose: () => void;
}

const EMOJI_SHEET_DETENTS = ["medium", "large"] as const;

export const EmojiPickerSheet = ({ open, quote, onSelect, onClose }: EmojiPickerSheetProps) => (
  <GlassSheet open={open} onClose={onClose} detents={EMOJI_SHEET_DETENTS} fullBleed>
    <EmojiPicker quote={quote} onSelect={onSelect} />
  </GlassSheet>
);
