import type { EmojiCategory } from "#lib/components/emojiPicker/types.js";
import { createContext } from "svelte";

interface EmojiPickerNavigationContext {
  activeId: EmojiCategory | null;
  scrollToCategory: (id: EmojiCategory) => void;
}

export const [getEmojiPickerNavigationContext, setEmojiPickerNavigationContext] =
  createContext<EmojiPickerNavigationContext>();
