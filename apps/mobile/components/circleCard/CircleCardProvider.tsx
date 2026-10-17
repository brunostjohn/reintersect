import type { ReactNode } from "react";
import type { CircleCardRequest } from "./types";
import { createContext, useContext, useMemo } from "react";
import { useCardSheet } from "@/components/profileCard/useCardSheet";
import { CircleCardSheet } from "./CircleCardSheet";

export interface CircleCardValue {
  readonly open: (request: CircleCardRequest) => void;
}

const CircleCardContext = createContext<CircleCardValue | null>(null);

export const useCircleCard = () => {
  const value = useContext(CircleCardContext);

  if (!value) throw new Error("useCircleCard must be used within CircleCardProvider");

  return value;
};

export interface CircleCardProviderProps {
  children: ReactNode;
}

export const CircleCardProvider = ({ children }: CircleCardProviderProps) => {
  const { open, sheet } = useCardSheet<CircleCardRequest>();
  const value = useMemo((): CircleCardValue => ({ open }), [open]);

  return (
    <CircleCardContext.Provider value={value}>
      {children}
      {sheet === null ? null : (
        <CircleCardSheet
          key={sheet.key}
          slug={sheet.request.slug}
          open={sheet.open}
          onClose={sheet.onClose}
          onDismiss={sheet.onDismiss}
          closeThen={sheet.closeThen}
        />
      )}
    </CircleCardContext.Provider>
  );
};
