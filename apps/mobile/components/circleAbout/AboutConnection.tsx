import type {
  ConnectPeerIdentity,
  connectIdentity,
} from "@reintersect/connect-svelte/connectIdentity";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { ConnectPeerLogo } from "@/components/connect/ConnectPeerLogo";
import { peerKindLabel } from "@/components/connect/peerKindCopy";
import { AboutSection } from "./AboutSection";

const LOGO_SIZE = 24;

type ConnectionIdentity = ReturnType<typeof connectIdentity>;

const peerStateLabel = (connection: ConnectionIdentity, peer: ConnectPeerIdentity) => {
  if (connection.readOnly) return m.connect_sidebar_disconnected();
  if (connection.paused || peer.status === "paused") return m.connect_sidebar_paused();

  return null;
};

export interface AboutConnectionProps {
  connection: ConnectionIdentity;
}

export const AboutConnection = ({ connection }: AboutConnectionProps) => {
  const peers = connection.peers.filter(({ id }) => id !== connection.ownPeerId);

  if (peers.length === 0) return null;

  return (
    <AboutSection label={m.circle_about_section_connected()} testID="circleAboutConnection">
      {peers.map((peer) => {
        const state = peerStateLabel(connection, peer);

        return (
          <View key={peer.id} className="min-h-9 min-w-0 flex-row items-center gap-2.5 py-1.5">
            <ConnectPeerLogo
              id={peer.id}
              organizationId={peer.organizationId}
              name={peer.displayName}
              avatarUrl={peer.avatarUrl}
              size={LOGO_SIZE}
            />
            <View className="min-w-0 flex-1">
              <Text className="text-[13px] text-foreground leading-5" numberOfLines={1}>
                {peer.displayName}
              </Text>
              <Text className="text-muted-foreground text-xs leading-4" numberOfLines={1}>
                {state === null
                  ? peerKindLabel(peer.kind)
                  : `${peerKindLabel(peer.kind)} · ${state}`}
              </Text>
            </View>
          </View>
        );
      })}
    </AboutSection>
  );
};
