import type { ReactNode } from "react";
import type { RowUpgradeQueue, RowUpgradeScheduler } from "./rowUpgradeQueue";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { createRowUpgradeQueue, createRowUpgradeTicket } from "./rowUpgradeQueue";

export interface RowUpgrade {
  readonly upgraded: boolean;
  readonly upgradeNow: () => void;
}

const FRAME_SCHEDULER: RowUpgradeScheduler = {
  frame: (run) => requestAnimationFrame(run),
  cancelFrame: (handle) => cancelAnimationFrame(handle),
  afterFlush: (run) => queueMicrotask(run),
  now: () => performance.now(),
};

const ALWAYS_UPGRADED: RowUpgrade = { upgraded: true, upgradeNow: () => undefined };

const RowUpgradesContext = createContext<RowUpgradeQueue | null>(null);

const RowUpgradeContext = createContext<RowUpgrade>(ALWAYS_UPGRADED);

export interface RowUpgradesProviderProps {
  readonly ready: boolean;
  readonly children: ReactNode;
}

export const RowUpgradesProvider = ({ ready, children }: RowUpgradesProviderProps) => {
  const [queue] = useState(() => createRowUpgradeQueue(FRAME_SCHEDULER));

  useEffect(() => queue.setReady(ready), [queue, ready]);

  useEffect(() => () => queue.dispose(), [queue]);

  return <RowUpgradesContext.Provider value={queue}>{children}</RowUpgradesContext.Provider>;
};

export const useRowUpgrade = (): RowUpgrade => {
  const queue = useContext(RowUpgradesContext);
  const [ticket] = useState(() => createRowUpgradeTicket(queue === null));
  const upgraded = useSyncExternalStore(ticket.subscribe, ticket.granted);

  useEffect(() => {
    if (queue === null) {
      ticket.grant();
      return;
    }
    if (ticket.granted()) return;

    return queue.request(ticket);
  }, [queue, ticket]);

  return useMemo(() => ({ upgraded, upgradeNow: ticket.grant }), [upgraded, ticket]);
};

export interface RowUpgradeScopeProps {
  readonly children: ReactNode;
}

export const RowUpgradeScope = ({ children }: RowUpgradeScopeProps) => {
  const upgrade = useRowUpgrade();

  return <RowUpgradeContext.Provider value={upgrade}>{children}</RowUpgradeContext.Provider>;
};

export const useRowUpgraded = () => useContext(RowUpgradeContext);
