import type { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { cn, Text } from "@reintersect/ui-react-native";
import { Lock } from "lucide-react-native";
import { View } from "react-native";
import { readOnlyLine } from "@/components/connect/readOnlyLine";
import { Icon } from "@/components/native/Icon";

type ConnectionIdentity = ReturnType<typeof connectIdentity>;

export interface ConnectedReadOnlyBannerProps {
  connection: ConnectionIdentity & {
    counterpart: NonNullable<ConnectionIdentity["counterpart"]>;
  };
  className?: string;
}

export const ConnectedReadOnlyBanner = ({
  connection,
  className,
}: ConnectedReadOnlyBannerProps) => (
  <View
    testID="connectReadOnlyBanner"
    accessibilityRole="text"
    className={cn(
      "flex-row items-start gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2.5",
      className,
    )}
  >
    <View className="h-5 justify-center">
      <Icon icon={Lock} size={14} tone="secondary" />
    </View>
    <Text className="min-w-0 flex-1 text-[15px] text-muted-foreground leading-5">
      {readOnlyLine({
        ownPeerId: connection.ownPeerId,
        peers: connection.peers,
        since: connection.readOnlySince,
        workspace: connection.counterpart.displayName,
      })}
    </Text>
  </View>
);
