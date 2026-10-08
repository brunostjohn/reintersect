import type { ReactNode } from "react";
import type { ArchiveMessage, ArchiveMessageSource } from "./types";
import { createContext, useContext } from "react";
import { archiveSourceKey } from "./archiveReplies";

type FindArchiveMessage = (source: ArchiveMessageSource) => ArchiveMessage | undefined;

const ArchiveMessageIndexContext = createContext<FindArchiveMessage>(() => undefined);

export interface ArchiveMessageIndexProps {
  rows: ReadonlyArray<ArchiveMessage>;
  children: ReactNode;
}

export const ArchiveMessageIndex = ({ rows, children }: ArchiveMessageIndexProps) => {
  const parent = useContext(ArchiveMessageIndexContext);
  const bySource = new Map(rows.map((row) => [archiveSourceKey(row), row]));
  const find = (source: ArchiveMessageSource) =>
    bySource.get(archiveSourceKey(source)) ?? parent(source);

  return (
    <ArchiveMessageIndexContext.Provider value={find}>
      {children}
    </ArchiveMessageIndexContext.Provider>
  );
};

export const useFindArchiveMessage = () => useContext(ArchiveMessageIndexContext);
