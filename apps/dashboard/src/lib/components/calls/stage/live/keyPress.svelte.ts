import { on } from "svelte/events";
import { isStageKeyEvent } from "./keyHold.svelte";

export interface KeyPressOptions {
  readonly key: string;
  readonly enabled: () => boolean;
  readonly onPress: () => void;
}

export const useKeyPress = ({ key, enabled, onPress }: KeyPressOptions) => {
  $effect(() => {
    if (!enabled()) return;

    return on(window, "keydown", (event) => {
      if (event.repeat || event.defaultPrevented) return;
      if (!isStageKeyEvent(event, key)) return;

      onPress();
    });
  });
};
