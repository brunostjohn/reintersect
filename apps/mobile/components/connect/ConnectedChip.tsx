import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { ConnectPeersSheet } from "@/components/connect/ConnectPeersSheet";
import { PeerKindGlyph } from "@/components/connect/PeerKindGlyph";
import { haptics } from "@/lib/haptics";

export type ConnectedChipStatus = "connected" | "paused" | "disconnected";

export interface ConnectedChipProps {
  counterpart: ConnectPeerIdentity;
  ownPeerId: string;
  peers: ReadonlyArray<ConnectPeerIdentity>;
  status: ConnectedChipStatus;
  rosterCount: number;
}

const CHIP_LABELS: Record<ConnectedChipStatus, () => string> = {
  connected: m.connect_sidebar_header_connected,
  disconnected: m.connect_sidebar_disconnected,
  paused: m.connect_sidebar_paused,
};

const CHIP_CLASS =
  "h-7 shrink-0 flex-row items-center gap-1.5 rounded-full border border-border px-2.5";

export const ConnectedChip = ({
  counterpart,
  ownPeerId,
  peers,
  status,
  rosterCount,
}: ConnectedChipProps) => {
  const [open, setOpen] = useState(false);
  const label = CHIP_LABELS[status]();
  const content = (
    <>
      <PeerKindGlyph kind={counterpart.kind} />
      <Text numberOfLines={1} className="text-[13px] text-muted-foreground leading-4">
        {label}
      </Text>
    </>
  );

  if (status === "disconnected") {
    return (
      <View testID="connectedChip" className={CHIP_CLASS}>
        {content}
      </View>
    );
  }

  return (
    <>
      <Pressable
        testID="connectedChip"
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={m.connect_sidebar_header_peers_aria()}
        hitSlop={8}
        onPress={() => {
          haptics.select();
          setOpen(true);
        }}
        className={`${CHIP_CLASS} active:bg-muted`}
      >
        {content}
      </Pressable>
      <ConnectPeersSheet
        open={open}
        onClose={() => setOpen(false)}
        counterpartKind={counterpart.kind}
        ownPeerId={ownPeerId}
        peers={peers}
        rosterCount={rosterCount}
      />
    </>
  );
};
