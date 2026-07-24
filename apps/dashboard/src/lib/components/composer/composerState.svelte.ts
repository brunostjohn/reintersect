import type { ComposerEntrypoint } from "$lib/analytics";
import { analytics } from "$lib/analytics";

interface OpenComposerOptions {
  entrypoint: ComposerEntrypoint;
  circleId?: string;
}

const createComposerState = () => {
  let open = $state(false);
  let subscribers = $state<((open: boolean) => void)[]>([]);
  let hasUserFuckedWithComposer = $state(false);
  let resetOnNextOpen = $state(false);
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

      const openedFromShortcut =
        entrypoint === "app_shortcut" || entrypoint === "keyboard_shortcut";

      analytics.capture("composer_opened", {
        circle_id: circleId,
        entrypoint,
        ...(openedFromShortcut ? { $set_once: { used_any_shortcut: new Date() } } : {}),
      });
      setOpen(true);
    },
    get hasUserFuckedWithComposer() {
      return hasUserFuckedWithComposer;
    },
    set hasUserFuckedWithComposer(value: boolean) {
      hasUserFuckedWithComposer = value;
    },
    subscribe(callback: (open: boolean) => void) {
      subscribers.push(callback);
    },
    unsubscribe(callback: (open: boolean) => void) {
      subscribers = subscribers.filter((cb) => cb !== callback);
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

const createComposerTeam = () => {
  let team = $state<string | null>(null);

  return {
    set team(value: string | null) {
      team = value;
    },

    get team() {
      return team;
    },
  };
};

export const composerTeam = createComposerTeam();
