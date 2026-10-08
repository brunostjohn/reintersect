import type { ReactNode } from "react";
import { CircleConnectionContext } from "@/components/connect/circleConnectionContext";
import { useCircleConnection } from "@/components/connect/useCircleConnection";

export interface CircleConnectionProviderProps {
  teamId: string | undefined;
  children: ReactNode;
}

export const CircleConnectionProvider = ({ teamId, children }: CircleConnectionProviderProps) => {
  const connection = useCircleConnection(teamId);

  return (
    <CircleConnectionContext.Provider value={connection}>
      {children}
    </CircleConnectionContext.Provider>
  );
};
