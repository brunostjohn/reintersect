import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { UsersRound } from "lucide-react-native";
import { View } from "react-native";
import { ConnectPeerLogo } from "@/components/connect/ConnectPeerLogo";
import { PeerKindGlyph } from "@/components/connect/PeerKindGlyph";
import { peerKindLabel, peerRule, rosterLine } from "@/components/connect/peerKindCopy";
import { FitSheetList } from "@/components/lists/FitSheetList";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";

export interface ConnectPeersSheetProps {
  open: boolean;
  onClose: () => void;
  counterpartKind: ConnectPeerIdentity["kind"];
  ownPeerId: string;
  peers: ReadonlyArray<ConnectPeerIdentity>;
  rosterCount: number;
}

const HEADER_HEIGHT = 36;
const PEER_ROW_HEIGHT = 44;
const FOOTER_HEIGHT = 96;

const PEER_GAP = { gap: 12 };

const PeerLine = ({ peer, own }: { peer: ConnectPeerIdentity; own: boolean }) => {
  if (own) {
    return (
      <Text className="text-[13px] text-muted-foreground leading-4">
        {m.connect_sidebar_peer_this_workspace()}
      </Text>
    );
  }

  return (
    <View className="flex-row items-center gap-1">
      <PeerKindGlyph kind={peer.kind} />
      <Text className="text-[13px] text-muted-foreground leading-4">
        {peerKindLabel(peer.kind)}
        {peer.status === "paused" ? ` · ${m.connect_sidebar_paused()}` : ""}
      </Text>
    </View>
  );
};

export const ConnectPeersSheet = ({
  open,
  onClose,
  counterpartKind,
  ownPeerId,
  peers,
  rosterCount,
}: ConnectPeersSheetProps) => {
  const roster = rosterLine({ peers, rosterCount });

  return (
    <GlassSheet open={open} onClose={onClose} testID="connectPeersSheet">
      <FitSheetList
        data={peers}
        estimate={HEADER_HEIGHT + peers.length * PEER_ROW_HEIGHT + FOOTER_HEIGHT}
        estimatedItemSize={PEER_ROW_HEIGHT}
        extraData={ownPeerId}
        keyExtractor={(peer) => peer.id}
        contentContainerStyle={{ paddingBottom: 24, paddingHorizontal: 16 }}
        columnWrapperStyle={PEER_GAP}
        ListHeaderComponent={
          <Text accessibilityRole="header" className="pb-3 font-semibold text-headline">
            {m.connect_sidebar_header_peers_aria()}
          </Text>
        }
        renderItem={({ item }) => (
          <View className="flex-row items-center gap-3">
            <ConnectPeerLogo
              id={item.id}
              organizationId={item.organizationId}
              name={item.displayName}
              avatarUrl={item.avatarUrl}
              size={32}
            />
            <View className="min-w-0 flex-1 gap-0.5">
              <Text numberOfLines={1} className="font-medium text-[15px] leading-5">
                {item.displayName}
              </Text>
              <PeerLine peer={item} own={item.id === ownPeerId} />
            </View>
          </View>
        )}
        ListFooterComponent={
          <>
            {roster === undefined ? null : (
              <View testID="connectRosterLine" className="mt-3 flex-row items-center gap-3">
                <View className="w-8 items-center">
                  <Icon icon={UsersRound} size={14} tone="secondary" />
                </View>
                <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground tabular-nums leading-4">
                  {roster}
                </Text>
              </View>
            )}
            <View className="mt-4 h-px bg-border" />
            <Text className="pt-3 text-[13px] text-muted-foreground leading-5">
              {peerRule(counterpartKind)}
            </Text>
          </>
        }
      />
    </GlassSheet>
  );
};
