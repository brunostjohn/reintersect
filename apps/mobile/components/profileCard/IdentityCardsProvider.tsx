import type { ReactNode } from "react";
import { CircleCardProvider } from "@/components/circleCard/CircleCardProvider";
import { ProfileCardProvider } from "./ProfileCardProvider";

export interface IdentityCardsProviderProps {
  children: ReactNode;
}

export const IdentityCardsProvider = ({ children }: IdentityCardsProviderProps) => (
  <ProfileCardProvider>
    <CircleCardProvider>{children}</CircleCardProvider>
  </ProfileCardProvider>
);
