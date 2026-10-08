import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { ReactNode } from "react";
import { createContext, useContext } from "react";
import { CircleConnectionProvider } from "@/components/connect/CircleConnectionProvider";

export type Circle = NonNullable<QueryResultType<typeof queries.circles.thisCircle>>;

export interface CircleContextValue {
  slug: string;
  circle: Circle | undefined;
}

const CircleContext = createContext<CircleContextValue | null>(null);

export interface CircleProviderProps extends CircleContextValue {
  children: ReactNode;
}

export const CircleProvider = ({ children, slug, circle }: CircleProviderProps) => {
  const value = { circle, slug };
  return (
    <CircleContext.Provider value={value}>
      <CircleConnectionProvider teamId={circle?.id}>{children}</CircleConnectionProvider>
    </CircleContext.Provider>
  );
};

export const useCircle = (): CircleContextValue => {
  const value = useContext(CircleContext);
  if (!value) throw new Error("useCircle must be used within a CircleProvider");
  return value;
};
