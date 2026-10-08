import type { ReactNode } from "react";
import { createContext, useContext, useEffect, useState } from "react";
import { useActiveMemberIds } from "@/lib/member";
import { RealtimeActivityStore } from "./store";

const RealtimeActivityContext = createContext<RealtimeActivityStore | null>(null);

export const RealtimeActivityProvider = ({ children }: { children: ReactNode }) => {
  const { memberId } = useActiveMemberIds();
  const [store, setStore] = useState<RealtimeActivityStore | null>(null);

  useEffect(() => {
    const created = new RealtimeActivityStore({ selfMemberId: memberId });
    setStore(created);
    return () => {
      setStore(null);
      created.dispose();
    };
  }, [memberId]);

  return (
    <RealtimeActivityContext.Provider value={store}>{children}</RealtimeActivityContext.Provider>
  );
};

export const useRealtimeActivityStore = () => useContext(RealtimeActivityContext);
