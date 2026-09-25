import type { PickerCategoryId } from "#lib/components/emojiPicker/types.js";
import { createContext } from "svelte";

interface EmojiPickerNavigationContext {
  activeId: PickerCategoryId | null;
  scrollToCategory: (id: PickerCategoryId) => void;
}

export const [getEmojiPickerNavigationContext, setEmojiPickerNavigationContext] =
  createContext<EmojiPickerNavigationContext>();
