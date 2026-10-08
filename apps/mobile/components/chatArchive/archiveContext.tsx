import type { ReactNode } from "react";
import type { ChatArchiveProvider } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { createContext, useContext, useState } from "react";
import { customEmojiImagesByName } from "./archiveReactionGlyphs";

interface ArchiveContextValue {
  circleSlug: string;
  provider: ChatArchiveProvider;
  showChannel: boolean;
  customImages: ReadonlyMap<string, string>;
  isExpanded: (messageId: string) => boolean;
  toggleExpanded: (messageId: string) => void;
}

const ArchiveContext = createContext<ArchiveContextValue | null>(null);

export interface ArchiveProviderProps {
  circleSlug: string;
  provider: ChatArchiveProvider;
  showChannel: boolean;
  children: ReactNode;
}

export const ArchiveProvider = ({
  circleSlug,
  provider,
  showChannel,
  children,
}: ArchiveProviderProps) => {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [customEmoji] = useQuery(queries.customEmoji.workspace({}));

  const toggleExpanded = (messageId: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(messageId)) next.add(messageId);
      return next;
    });

  const value = {
    circleSlug,
    customImages: customEmojiImagesByName(customEmoji),
    isExpanded: (messageId: string) => expanded.has(messageId),
    provider,
    showChannel,
    toggleExpanded,
  };

  return <ArchiveContext.Provider value={value}>{children}</ArchiveContext.Provider>;
};

export const useArchive = () => {
  const value = useContext(ArchiveContext);
  if (!value) throw new Error("useArchive must be used within an ArchiveProvider");
  return value;
};
