import type { NotificationKey } from "@reintersect/effect/schema";
import { createContext } from "svelte";

export class NotificationReadContext {
  activeReadKey = $state<NotificationKey>();
  #readRevision = $state(0);

  get readRevision() {
    return this.#readRevision;
  }

  setActiveReadKey = (readKey: NotificationKey | undefined) => {
    this.activeReadKey = readKey;
  };

  clearActiveReadKey = (readKey: NotificationKey | undefined) => {
    if (this.activeReadKey === readKey) this.activeReadKey = undefined;
  };

  isReading = (readKeys: readonly NotificationKey[]) =>
    this.activeReadKey !== undefined && readKeys.includes(this.activeReadKey);

  notifyReceived = (readKeys: readonly NotificationKey[]) => {
    if (this.isReading(readKeys)) this.refreshActiveReadKey();
  };

  refreshActiveReadKey = () => {
    if (this.activeReadKey !== undefined) this.#readRevision += 1;
  };
}

const [useNotificationReadContext, setContext] = createContext<NotificationReadContext>();

export const setNotificationReadContext = () => setContext(new NotificationReadContext());

export { useNotificationReadContext };
