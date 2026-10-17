import { useEffect, useSyncExternalStore } from "react";

const INTENT_LIMIT = 512;

export interface DisclosureIntent {
  readonly open: boolean;
  readonly whileActive: boolean;
}

const intents = new Map<string, DisclosureIntent>();

const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

const notify = () => {
  for (const listener of listeners) listener();
};

export const readDisclosure = (key: string) => intents.get(key);

export const writeDisclosure = (key: string, intent: DisclosureIntent | undefined) => {
  intents.delete(key);
  if (intent !== undefined) intents.set(key, intent);

  const [oldest] = intents.keys();

  if (intents.size > INTENT_LIMIT && oldest !== undefined) intents.delete(oldest);
  notify();
};

export const isExpired = (intent: DisclosureIntent | undefined, active: boolean) =>
  intent?.whileActive === true && !active;

export const resolveOpen = (intent: DisclosureIntent | undefined, active: boolean) =>
  intent === undefined || isExpired(intent, active) ? active : intent.open;

export const chainDisclosureKey = (conversationId: string, segmentKey: string) =>
  `${conversationId}/${segmentKey}`;

export const useChainDisclosure = (key: string, active: boolean) => {
  const intent = useSyncExternalStore(subscribe, () => intents.get(key));
  const expired = isExpired(intent, active);
  const open = resolveOpen(intent, active);

  useEffect(() => {
    if (expired) writeDisclosure(key, undefined);
  }, [expired, key]);

  return {
    open,
    toggle: () => writeDisclosure(key, { open: !open, whileActive: active }),
  };
};
