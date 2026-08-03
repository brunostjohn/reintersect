import type { ComposerEntrypoint } from "$lib/analytics";
import { SvelteSet } from "svelte/reactivity";
import { analytics } from "$lib/analytics";

interface OpenComposerOptions {
  entrypoint: ComposerEntrypoint;
  circleId?: string;
}

const createComposerState = () => {
  let open = $state(false);
  let resetOnNextOpen = $state(false);
  let pendingCircleId = $state<string | null>(null);
  const subscribers = new SvelteSet<(open: boolean) => void>();
  const setOpen = (value: boolean) => {
    open = value;
    subscribers.forEach((callback) => void callback(open));
  };

  return {
    set open(value: boolean) {
      setOpen(value);
    },
    get open() {
      return open;
    },
    openFrom({ circleId, entrypoint }: OpenComposerOptions) {
      if (open) return;

      pendingCircleId = circleId ?? null;
      const openedFromShortcut =
        entrypoint === "app_shortcut" || entrypoint === "keyboard_shortcut";

      analytics.capture("composer_opened", {
        circle_id: circleId,
        entrypoint,
        ...(openedFromShortcut ? { $set_once: { used_any_shortcut: new Date() } } : {}),
      });
      setOpen(true);
    },
    takePendingCircleId() {
      const circleId = pendingCircleId;
      pendingCircleId = null;
      return circleId;
    },
    subscribe(callback: (open: boolean) => void) {
      subscribers.add(callback);
    },
    unsubscribe(callback: (open: boolean) => void) {
      subscribers.delete(callback);
    },
    get resetOnNextOpen() {
      return resetOnNextOpen;
    },
    set resetOnNextOpen(value: boolean) {
      resetOnNextOpen = value;
    },
  };
};

export const composerState = createComposerState();
