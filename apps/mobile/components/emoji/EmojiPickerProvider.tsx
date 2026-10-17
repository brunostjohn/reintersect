import type { Href } from "expo-router";
import type { ReactNode } from "react";
import type { CustomEmojiPickSurface, CustomEmojiSource, EmojiPick } from "./types";
import { useRouter } from "expo-router";
import { createContext, useContext, useRef, useState } from "react";
import { captureMobileEvent } from "@/lib/analytics";
import { EmojiPickerSheet } from "./EmojiPickerSheet";
import { deliveredEmoji } from "./emojiPick";

export interface EmojiPickOptions {
  quote?: string;
  customEmoji?: CustomEmojiPickSurface;
  teamId?: string | null;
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

const addEmojiRoute = (source: CustomEmojiSource): Href =>
  source.kind === "workspace"
    ? "/settings/emoji"
    : { pathname: "/circle/[slug]/settings/emoji", params: { slug: source.slug } };

export const EmojiPickerProvider = ({ children }: { children: ReactNode }) => {
  const router = useRouter();
  const nested = useContext(EmojiPickerContext) !== null;
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<EmojiPickOptions>({});
  const pendingApplyRef = useRef<((emoji: string) => void) | null>(null);
  const pendingRouteRef = useRef<Href | null>(null);

  const pickEmoji: EmojiPickRequest = (apply, next) => {
    pendingApplyRef.current = apply;
    setOptions(next ?? {});
    setOpen(true);
  };

  const close = () => {
    pendingApplyRef.current = null;
    setOpen(false);
  };

  const handleSelect = (pick: EmojiPick) => {
    pendingApplyRef.current?.(deliveredEmoji(pick, options.customEmoji));
    if (pick.kind === "custom" && options.customEmoji !== undefined) {
      captureMobileEvent("custom_emoji_picked", {
        picked_from: options.customEmoji,
        source: pick.item.teamId === null ? "workspace" : "circle",
      });
    }
    close();
  };

  const handleAdd = (source: CustomEmojiSource) => {
    pendingRouteRef.current = addEmojiRoute(source);
    close();
  };

  const handleDismiss = () => {
    const route = pendingRouteRef.current;
    pendingRouteRef.current = null;
    if (route !== null) router.push(route);
  };

  const value = { pickEmoji };

  return (
    <EmojiPickerContext.Provider value={value}>
      {children}
      <EmojiPickerSheet
        open={open}
        quote={options.quote}
        surface={options.customEmoji}
        teamId={options.teamId ?? null}
        addable={!nested}
        onSelect={handleSelect}
        onAdd={handleAdd}
        onClose={close}
        onDismiss={handleDismiss}
      />
    </EmojiPickerContext.Provider>
  );
};
