import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Handshake, X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { ConnectedReadOnlyBanner } from "@/components/connect/ConnectedReadOnlyBanner";
import { ConversionTransitionBanner } from "@/components/connect/ConversionTransitionBanner";
import { useCircleConnectionState } from "@/components/connect/circleConnectionContext";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

export const CONNECTED_WELCOME_PARAM = "connected";

interface ConnectedWelcomeBannerProps {
  workspace: string;
  onDismiss: () => void;
}

const ConnectedWelcomeBanner = ({ workspace, onDismiss }: ConnectedWelcomeBannerProps) => (
  <View
    testID="connectWelcomeBanner"
    accessibilityRole="text"
    className="flex-row items-start gap-2 rounded-xl border border-border bg-muted/30 py-2.5 pr-1.5 pl-3"
  >
    <View className="h-5 justify-center">
      <Icon icon={Handshake} size={14} tone="secondary" />
    </View>
    <Text className="min-w-0 flex-1 text-[15px] leading-5">
      {m.connect_conversion_welcome({ workspace })}
    </Text>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={m.connect_conversion_welcome_dismiss()}
      hitSlop={8}
      onPress={() => {
        haptics.select();
        onDismiss();
      }}
      className="-my-1 size-7 items-center justify-center rounded-full active:bg-muted"
    >
      <Icon icon={X} size={14} tone="secondary" />
    </Pressable>
  </View>
);

const ConnectionStateBanner = () => {
  const router = useRouter();
  const params = useLocalSearchParams<{ connected?: string }>();
  const { identity } = useCircleConnectionState();
  const counterpart = identity?.counterpart;

  if (identity === undefined || counterpart === undefined) return null;

  if (identity.readOnly) {
    return (
      <View className="mx-4 mt-3">
        <ConnectedReadOnlyBanner connection={{ ...identity, counterpart }} />
      </View>
    );
  }

  if (!(identity.live && params[CONNECTED_WELCOME_PARAM] === "1")) return null;

  return (
    <View className="mx-4 mt-3">
      <ConnectedWelcomeBanner
        workspace={counterpart.displayName}
        onDismiss={() => router.setParams({ [CONNECTED_WELCOME_PARAM]: undefined })}
      />
    </View>
  );
};

export const CircleConnectionBanner = () => (
  <>
    <ConnectionStateBanner />
    <ConversionTransitionBanner />
  </>
);
