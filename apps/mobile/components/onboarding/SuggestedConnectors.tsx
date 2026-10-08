import type { ConnectionScope } from "@reintersect/backend/schema";
import type { OnboardingFlow } from "@/components/onboarding/steps";
import type { SuggestedToolkit } from "@/components/onboarding/suggestedToolkits";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useQuery } from "@tanstack/react-query";
import { Array, Effect } from "effect";
import { useRouter } from "expo-router";
import { CircleCheck } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { ToolkitLogo } from "@/components/brand/ToolkitLogo";
import { Icon } from "@/components/native/Icon";
import { suggestionsForFlow } from "@/components/onboarding/suggestedToolkits";
import { eq } from "@/lib/effect/client";
import { ConnectionsRPCClient } from "@/lib/effect/rpc";

const readConnections = Effect.fnUntraced(function* () {
  const client = yield* ConnectionsRPCClient;
  return yield* client.ListConnections();
});

interface ConnectorTileProps {
  toolkit: SuggestedToolkit;
  connected: boolean;
  onPress: () => void;
}

const ConnectorTile = ({ toolkit, connected, onPress }: ConnectorTileProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={m.onboarding_tools_connect_named({ toolkitName: toolkit.name })}
    accessibilityState={{ disabled: connected }}
    disabled={connected}
    onPress={onPress}
    className="min-h-[88px] flex-1 justify-between gap-3 rounded-xl border border-muted-foreground/25 p-3.5 active:bg-accent"
    style={{ borderCurve: "continuous" }}
  >
    <View className="flex-row items-center gap-2.5">
      <ToolkitLogo slug={toolkit.slug} size={24} />
      <Text numberOfLines={1} className="shrink font-medium text-sm">
        {toolkit.name}
      </Text>
    </View>
    {connected ? (
      <View className="flex-row items-center gap-1.5">
        <Icon icon={CircleCheck} size={14} />
        <Text className="text-[13px] text-muted-foreground">{m.common_status_connected()}</Text>
      </View>
    ) : (
      <Text className="text-[13px] text-muted-foreground">{m.common_actions_connect()}</Text>
    )}
  </Pressable>
);

export const SuggestedConnectors = ({ flow }: { flow: OnboardingFlow }) => {
  const router = useRouter();
  const scope: ConnectionScope = flow === "owner" ? "workspace" : "member";
  const connections = useQuery(
    eq.queryOptions({ queryKey: ["agentConnections", scope], queryFn: readConnections }),
  );

  const isConnected = (slug: string) =>
    (connections.data ?? []).some(
      (connection) =>
        connection.toolkitSlug === slug &&
        (connection.scope ?? "member") === scope &&
        connection.status === "ACTIVE",
    );

  const connect = (toolkitSlug: string) =>
    flow === "owner"
      ? router.push({ params: { toolkitSlug }, pathname: "/settings/agents/workspace/connectors" })
      : router.push({ params: { toolkitSlug }, pathname: "/settings/agents/connectors" });

  return (
    <View className="gap-2">
      {Array.chunksOf(suggestionsForFlow(flow), 2).map((pair) => (
        <View key={pair[0].slug} className="flex-row gap-2">
          {pair.map((toolkit) => (
            <ConnectorTile
              key={toolkit.slug}
              toolkit={toolkit}
              connected={isConnected(toolkit.slug)}
              onPress={() => connect(toolkit.slug)}
            />
          ))}
        </View>
      ))}
    </View>
  );
};
