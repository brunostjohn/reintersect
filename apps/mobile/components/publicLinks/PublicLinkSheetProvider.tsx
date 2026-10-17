import type { PublicLinkEntry, PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { ReactNode } from "react";
import { createContext, useContext, useMemo, useState } from "react";
import { readRouteSnapshot, useRouteSelector } from "@/lib/routeSnapshot";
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
  const [request, setRequest] = useState<PublicLinkSheetRequest | null>(null);
  const [shown, setShown] = useState(false);
  const onRequestRoute = useRouteSelector(({ pathname }) => request?.pathname === pathname);
  const value = useMemo(
    (): PublicLinkSheetValue => ({
      open: (source, entry) => {
        const { pathname } = readRouteSnapshot();

        setRequest((current) => ({ key: (current?.key ?? 0) + 1, source, entry, pathname }));
        setShown(true);
      },
    }),
    [],
  );

  return (
    <PublicLinkSheetContext.Provider value={value}>
      {children}
      {request === null ? null : (
        <PublicLinkSheet
          key={request.key}
          open={shown && onRequestRoute}
          source={request.source}
          entry={request.entry}
          onClose={() => setShown(false)}
          onDismiss={() => setRequest((current) => (current?.key === request.key ? null : current))}
        />
      )}
    </PublicLinkSheetContext.Provider>
  );
};
