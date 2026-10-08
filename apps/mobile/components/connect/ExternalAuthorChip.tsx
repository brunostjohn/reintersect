import type { ActorPeerKind } from "@reintersect/effect/clientUtils";
import { externalAuthorSubtitle } from "@reintersect/connect-svelte/externalAuthor";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { BrandLogo } from "@/components/brand/BrandLogo";

const GLYPH_SIZE = 12;

export interface ExternalAuthorChipProps {
  workspaceName: string;
  peerKind: ActorPeerKind | null;
}

export const ExternalAuthorChip = ({ workspaceName, peerKind }: ExternalAuthorChipProps) => (
  <View className="h-4 min-w-0 shrink flex-row items-center gap-1 rounded-full border border-border px-1.5">
    {peerKind === null || peerKind === "reintersect" ? null : (
      <BrandLogo name={peerKind} size={GLYPH_SIZE} tone="secondary" />
    )}
    <Text
      numberOfLines={1}
      className="shrink font-medium text-[11px] text-muted-foreground leading-[13px]"
    >
      {peerKind === null ? workspaceName : externalAuthorSubtitle({ peerKind, workspaceName })}
    </Text>
  </View>
);
