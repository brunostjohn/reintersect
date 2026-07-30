import type { EmojiMartData } from "#lib/components/emojiPicker/index.js";
import emojiDataJson from "#lib/components/emojiPicker/emojiData.json" with { type: "json" };

export const emojiData = emojiDataJson as EmojiMartData;
