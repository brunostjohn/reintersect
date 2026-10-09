import type { PublicLinkEntry, PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { usePublicLinkGate } from "@/hooks/publicLinks/usePublicLinkGate";
import { usePublicLinkSheet } from "./PublicLinkSheetProvider";

export const usePublicLinkMenuItem = (
  source: PublicLinkSource | undefined,
  entry: PublicLinkEntry,
): NativeMenuItem | null => {
  const { shareable } = usePublicLinkGate(source);
  const sheet = usePublicLinkSheet();

  if (source === undefined || !shareable) return null;

  return {
    label: m.public_links_menu_share(),
    icon: "globe",
    onPress: () => sheet.open(source, entry),
  };
};
