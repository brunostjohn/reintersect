import { useCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
import { CustomEmojiStore } from "./customEmojiStore.svelte";

export type {
  CustomEmojiCircle,
  CustomEmojiStoreOptions,
  EmojiPick,
  MyCirclesResult,
  WorkspaceEmojiSource,
} from "./types";
export { buildCustomEmojiSections, WORKSPACE_SECTION_ID } from "./customEmojiSections";
export { CustomEmojiStore } from "./customEmojiStore.svelte";
export { insertPickedEmoji, reactionKeyForPick } from "./insertPickedEmoji";
export { makeStoryCustomEmojiAdapter, STORY_CUSTOM_EMOJI } from "./storyCustomEmoji";

export const useCustomEmojiStore = () => {
  const adapter = useCustomEmojiAdapter();

  if (!(adapter instanceof CustomEmojiStore)) {
    throw new Error("useCustomEmojiStore must be used beneath TipTapContextProvider");
  }

  return adapter;
};
