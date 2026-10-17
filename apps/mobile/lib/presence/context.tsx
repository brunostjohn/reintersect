import type { ReactNode } from "react";
import type { MemberPresenceState, MyPresenceState, PresenceReader } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useMyMemberId } from "@/lib/member";
import { useRealtimeActivityStore } from "@/lib/realtimeActivity/context";
import { MY_OFFLINE_PRESENCE, OFFLINE_PRESENCE, PresenceDirectory } from "./directory";
import { presenceRowsOf } from "./presenceRows";

const PresenceContext = createContext<PresenceDirectory | null>(null);

const subscribeNoop = () => () => {};

const OFFLINE_READER: PresenceReader = {
  isOnline: () => false,
  presenceOf: () => "offline",
  statusOf: () => null,
  overrideOf: () => null,
  silencesAlert: () => false,
  myPresence: "offline",
  myOverride: null,
  myDndCallsRing: true,
};

export const PresenceProvider = ({ children }: { children: ReactNode }) => {
  const store = useRealtimeActivityStore();
  const selfMemberId = useMyMemberId();
  const [statuses] = useQuery(queries.people.memberStatuses());
  const rows = useMemo(() => presenceRowsOf(statuses), [statuses]);
  const [directory] = useState(() => new PresenceDirectory());

  useLayoutEffect(() => {
    directory.attachRealtime(store?.presence ?? null);
  }, [directory, store]);

  useLayoutEffect(() => {
    directory.setRows({ rows, selfMemberId });
  }, [directory, rows, selfMemberId]);

  useEffect(() => () => directory.dispose(), [directory]);

  return <PresenceContext.Provider value={directory}>{children}</PresenceContext.Provider>;
};

export const usePresence = (memberId: string | null | undefined): MemberPresenceState => {
  const directory = useContext(PresenceContext);

  return useSyncExternalStore(directory?.subscribe ?? subscribeNoop, () =>
    directory && memberId ? directory.stateOf(memberId) : OFFLINE_PRESENCE,
  );
};

export const useMyPresence = (): MyPresenceState => {
  const directory = useContext(PresenceContext);

  return useSyncExternalStore(
    directory?.subscribe ?? subscribeNoop,
    () => directory?.myState ?? MY_OFFLINE_PRESENCE,
  );
};

export const usePresenceReader = (): PresenceReader => {
  const directory = useContext(PresenceContext);

  return useSyncExternalStore(
    directory?.subscribe ?? subscribeNoop,
    () => directory?.reader ?? OFFLINE_READER,
  );
};
