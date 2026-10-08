import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { ConnectedChip } from "@/components/connect/ConnectedChip";
import { ConnectPeerLogo } from "@/components/connect/ConnectPeerLogo";
import { useCircleConnectionState } from "@/components/connect/circleConnectionContext";
import {
  circleHeaderTitle,
  connectedHeaderStatus,
} from "@/components/connect/circleConnectionMark";
import { useChatRoster } from "@/components/connect/useChatRoster";

const HERO_LOGO_SIZE = 44;

interface CircleHeroSource {
  name: string;
  external: boolean;
}

export const CircleHeroMark = ({ emoji }: { emoji: string }) => {
  const counterpart = useCircleConnectionState().identity?.counterpart;

  if (counterpart === undefined) {
    return (
      <Text accessibilityElementsHidden className="text-[44px] leading-[52px]">
        {emoji}
      </Text>
    );
  }

  return (
    <View className="h-[52px] justify-center">
      <ConnectPeerLogo
        id={counterpart.id}
        organizationId={counterpart.organizationId}
        name={counterpart.displayName}
        avatarUrl={counterpart.avatarUrl}
        size={HERO_LOGO_SIZE}
      />
    </View>
  );
};

export const CircleHeroConnectionLine = ({ name, external }: CircleHeroSource) => {
  const { complete, identity } = useCircleConnectionState();
  const roster = useChatRoster();
  const { notConnected, subtitle } = circleHeaderTitle({
    connection: identity,
    external,
    name,
    settled: complete,
  });
  const counterpart = identity?.counterpart;

  if (!(subtitle || counterpart || notConnected)) return null;

  return (
    <View className="mt-1.5 flex-row flex-wrap items-center gap-x-2.5 gap-y-1.5">
      {subtitle ? (
        <Text className="shrink text-[15px] text-muted-foreground leading-5">{subtitle}</Text>
      ) : null}
      {counterpart && identity ? (
        <ConnectedChip
          counterpart={counterpart}
          ownPeerId={identity.ownPeerId}
          peers={identity.peers}
          status={connectedHeaderStatus(identity)}
          rosterCount={roster.live?.rosterCount ?? 0}
        />
      ) : null}
      {notConnected ? (
        <View
          testID="notConnectedChip"
          className="h-7 flex-row items-center rounded-full border border-border border-dashed px-2.5"
        >
          <Text className="text-[13px] text-muted-foreground leading-4">
            {m.connect_sidebar_header_not_connected()}
          </Text>
        </View>
      ) : null}
    </View>
  );
};
