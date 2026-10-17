import type { ReactNode } from "react";
import type { ProfileCardRequest } from "./types";
import { createContext, useContext, useMemo } from "react";
import { ProfileCardSheet } from "./ProfileCardSheet";
import { useCardSheet } from "./useCardSheet";

export interface ProfileCardValue {
  readonly open: (request: ProfileCardRequest) => void;
}

const ProfileCardContext = createContext<ProfileCardValue | null>(null);

export const useProfileCard = () => {
  const value = useContext(ProfileCardContext);

  if (!value) throw new Error("useProfileCard must be used within ProfileCardProvider");

  return value;
};

export interface ProfileCardProviderProps {
  children: ReactNode;
}

export const ProfileCardProvider = ({ children }: ProfileCardProviderProps) => {
  const { open, sheet } = useCardSheet<ProfileCardRequest>();
  const value = useMemo((): ProfileCardValue => ({ open }), [open]);

  return (
    <ProfileCardContext.Provider value={value}>
      {children}
      {sheet === null ? null : (
        <ProfileCardSheet
          key={sheet.key}
          memberId={sheet.request.memberId}
          open={sheet.open}
          onClose={sheet.onClose}
          onDismiss={sheet.onDismiss}
          closeThen={sheet.closeThen}
        />
      )}
    </ProfileCardContext.Provider>
  );
};
