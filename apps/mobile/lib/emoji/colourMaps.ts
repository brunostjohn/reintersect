import type { EmojiColourMaps } from "@reintersect/effect/emojiColours";
import { loadEmojiColourMaps } from "@reintersect/effect/emojiColours/maps";
import { captureException } from "@sentry/react-native";
import { useSyncExternalStore } from "react";

interface ColourMapStore {
  maps: EmojiColourMaps | null;
  requested: boolean;
}

const store: ColourMapStore = { maps: null, requested: false };

const listeners = new Set<() => void>();

const requestMaps = () => {
  if (store.requested) return;
  store.requested = true;

  loadEmojiColourMaps()
    .then((maps) => {
      store.maps = maps;
      for (const listener of listeners) listener();
    })
    .catch(captureException);
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  requestMaps();

  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = () => store.maps;

export const useEmojiColourMap = (emoji: string) =>
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot)?.[emoji];
