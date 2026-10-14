import type { AppLogEvent } from "./types";
import { createContext } from "svelte";
import { MediaQuery, SvelteSet } from "svelte/reactivity";
import { ListRowMenu } from "$lib/components/circleChat/listRowMenu.svelte";

const HOVER_PILL_MEDIA = "(min-width: 1024px) and (hover: hover) and (pointer: fine)";

export interface AppLogActions {
  readonly move: (threadId: string) => void;
  readonly open: (threadId: string) => void;
  readonly openHref: (threadId: string) => string;
  readonly chatHref: (anchorEntryId: string) => string;
  readonly copyLink: (threadId: string) => void;
  readonly claimArrival: (key: string, createdAt: number) => boolean;
}

export interface AppLogExpansion {
  readonly isOpen: (key: string) => boolean;
  readonly wasOpened: (key: string) => boolean;
  readonly set: (key: string, open: boolean) => void;
}

interface AppLogContext {
  readonly menu: ListRowMenu<AppLogEvent>;
  readonly actions: AppLogActions;
  readonly expansion: AppLogExpansion;
  readonly hoverPill: MediaQuery;
}

const [getAppLog, setAppLog] = createContext<AppLogContext>();

export const APP_LOG_ROW_ATTRIBUTE = "data-app-log-row";

const createExpansion = (): AppLogExpansion => {
  const open = new SvelteSet<string>();
  const opened = new SvelteSet<string>();

  return {
    isOpen: (key) => open.has(key),
    wasOpened: (key) => opened.has(key),
    set: (key, next) => {
      if (!next) {
        open.delete(key);
        return;
      }

      open.add(key);
      opened.add(key);
    },
  };
};

export const provideAppLog = (actions: AppLogActions) =>
  setAppLog({
    menu: new ListRowMenu<AppLogEvent>({
      rowAttribute: APP_LOG_ROW_ATTRIBUTE,
      blocked: () => false,
    }),
    actions,
    expansion: createExpansion(),
    hoverPill: new MediaQuery(HOVER_PILL_MEDIA),
  });

export const useAppLog = () => getAppLog();
