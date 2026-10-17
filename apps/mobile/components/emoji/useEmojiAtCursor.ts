import type { EnrichedComposer } from "@/hooks/editor/useEnrichedComposer";
import { insertAtSelection } from "@/components/chat/composer/insertAtSelection";
import { useEmojiPicker } from "./EmojiPickerProvider";

export interface EmojiAtCursorOptions {
  readonly composer: EnrichedComposer;
  readonly teamId?: string | null;
}

export const useEmojiAtCursor = ({ composer, teamId = null }: EmojiAtCursorOptions) => {
  const { pickEmoji } = useEmojiPicker();

  return () => {
    const selection = { ...composer.selection.current };

    pickEmoji(
      (emoji) => {
        insertAtSelection({ editor: composer.ref.current, selection, text: emoji });
        composer.ref.current?.focus();
      },
      { customEmoji: "composer", teamId },
    );
  };
};
