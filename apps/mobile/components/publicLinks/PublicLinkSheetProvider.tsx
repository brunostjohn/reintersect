import type { PublicLinkEntry, PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { ReactNode } from "react";
import { usePathname } from "expo-router";
import { createContext, useContext, useState } from "react";
import { PublicLinkSheet } from "./PublicLinkSheet";

interface PublicLinkSheetRequest {
  readonly key: number;
  readonly source: PublicLinkSource;
  readonly entry: PublicLinkEntry;
  readonly pathname: string;
}

export interface PublicLinkSheetValue {
  readonly open: (source: PublicLinkSource, entry: PublicLinkEntry) => void;
}

const PublicLinkSheetContext = createContext<PublicLinkSheetValue | null>(null);

export const usePublicLinkSheet = () => {
  const value = useContext(PublicLinkSheetContext);

  if (!value) throw new Error("usePublicLinkSheet must be used within PublicLinkSheetProvider");

  return value;
};

export const PublicLinkSheetProvider = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname();
  const [request, setRequest] = useState<PublicLinkSheetRequest | null>(null);
  const [shown, setShown] = useState(false);

  const open = (source: PublicLinkSource, entry: PublicLinkEntry) => {
    setRequest((current) => ({ key: (current?.key ?? 0) + 1, source, entry, pathname }));
    setShown(true);
  };

  return (
    <PublicLinkSheetContext.Provider value={{ open }}>
      {children}
      {request === null ? null : (
        <PublicLinkSheet
          key={request.key}
          open={shown && request.pathname === pathname}
          source={request.source}
          entry={request.entry}
          onClose={() => setShown(false)}
          onDismiss={() => setRequest((current) => (current?.key === request.key ? null : current))}
        />
      )}
    </PublicLinkSheetContext.Provider>
  );
};
