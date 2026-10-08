import type { ReactNode } from "react";
import type { Emoji } from "@/lib/emoji/types";
import { createContext, useContext, useRef, useState } from "react";
import { EmojiPickerSheet } from "@/components/emoji/EmojiPickerSheet";

export interface EmojiPickOptions {
  quote?: string;
}

export type EmojiPickRequest = (apply: (emoji: string) => void, options?: EmojiPickOptions) => void;

interface EmojiPickerValue {
  pickEmoji: EmojiPickRequest;
}

const EmojiPickerContext = createContext<EmojiPickerValue | null>(null);

export const useEmojiPicker = () => {
  const value = useContext(EmojiPickerContext);
  if (!value) throw new Error("useEmojiPicker must be used within EmojiPickerProvider");
  return value;
};

export const EmojiPickerProvider = ({ children }: { children: ReactNode }) => {
  const [open, setOpen] = useState(false);
  const [quote, setQuote] = useState<string | undefined>(undefined);
  const pendingApplyRef = useRef<((emoji: string) => void) | null>(null);

  const pickEmoji: EmojiPickRequest = (apply, options) => {
    pendingApplyRef.current = apply;
    setQuote(options?.quote);
    setOpen(true);
  };

  const close = () => {
    pendingApplyRef.current = null;
    setOpen(false);
  };

  const handleSelect = (emoji: Emoji) => {
    const native = emoji.skins[0]?.native;
    if (native) pendingApplyRef.current?.(native);
    close();
  };

  const value = { pickEmoji };

  return (
    <EmojiPickerContext.Provider value={value}>
      {children}
      <EmojiPickerSheet open={open} quote={quote} onSelect={handleSelect} onClose={close} />
    </EmojiPickerContext.Provider>
  );
};
