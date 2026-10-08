import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { Text } from "@reintersect/ui-react-native";
import { ConnectPeerLogo } from "@/components/connect/ConnectPeerLogo";

const ROW_LOGO_SIZE = 22;

export interface CircleRowLeadingProps {
  emoji: string;
  counterpart: ConnectPeerIdentity | undefined;
}

export const CircleRowLeading = ({ emoji, counterpart }: CircleRowLeadingProps) =>
  counterpart === undefined ? (
    <Text className="text-[21px]">{emoji}</Text>
  ) : (
    <ConnectPeerLogo
      id={counterpart.id}
      organizationId={counterpart.organizationId}
      name={counterpart.displayName}
      avatarUrl={counterpart.avatarUrl}
      size={ROW_LOGO_SIZE}
    />
  );
