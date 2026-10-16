import { useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { useCallback } from "react";

export const useBlockOpenLink = () => {
  const { onOpenLink } = useTiptapContentOptions();

  return useCallback((href: string) => onOpenLink?.(href), [onOpenLink]);
};
