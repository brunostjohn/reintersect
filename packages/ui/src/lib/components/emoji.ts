import type { EmojiMartData } from "./emojiPicker";
import emojiDataJson from "./emojiPicker/emojiData.json" with { type: "json" };

export const emojiData = emojiDataJson as EmojiMartData;
