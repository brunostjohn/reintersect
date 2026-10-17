import type { ConnectedReadOnlyBannerProps } from "@/components/connect/ConnectedReadOnlyBanner";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Handshake, X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { ConnectedReadOnlyBanner } from "@/components/connect/ConnectedReadOnlyBanner";
import { ConversionTransitionBanner } from "@/components/connect/ConversionTransitionBanner";
import { useCircleConnectionState } from "@/components/connect/circleConnectionContext";
import { useConversionTransition } from "@/components/connect/useConversionTransition";
import { Icon } from "@/components/native/Icon";
import { Presence } from "@/components/native/Presence";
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
    className="flex-row items-start gap-2 rounded-xl border border-border bg-background py-2.5 pr-1.5 pl-3"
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

type ReadOnlyConnection = ConnectedReadOnlyBannerProps["connection"];

type ConnectionBanner =
  | { readonly kind: "readOnly"; readonly connection: ReadOnlyConnection }
  | { readonly kind: "welcome"; readonly workspace: string };

const useConnectionBanner = (): ConnectionBanner | null => {
  const params = useLocalSearchParams<{ connected?: string }>();
  const { identity } = useCircleConnectionState();
  const counterpart = identity?.counterpart;

  if (identity === undefined || counterpart === undefined) return null;
  if (identity.readOnly) return { kind: "readOnly", connection: { ...identity, counterpart } };
  if (!(identity.live && params[CONNECTED_WELCOME_PARAM] === "1")) return null;

  return { kind: "welcome", workspace: counterpart.displayName };
};

const ConnectionStateBanner = () => {
  const router = useRouter();
  const banner = useConnectionBanner();

  return (
    <Presence value={banner}>
      {(shown) => (
        <View className="mx-4 mt-3">
          {shown.kind === "readOnly" ? (
            <ConnectedReadOnlyBanner connection={shown.connection} className="bg-background" />
          ) : (
            <ConnectedWelcomeBanner
              workspace={shown.workspace}
              onDismiss={() => router.setParams({ [CONNECTED_WELCOME_PARAM]: undefined })}
            />
          )}
        </View>
      )}
    </Presence>
  );
};

const ConversionBanner = () => {
  const conversion = useConversionTransition();

  return (
    <Presence value={conversion === undefined ? null : true}>
      {() => <ConversionTransitionBanner />}
    </Presence>
  );
};

export const CircleConnectionBanner = () => (
  <>
    <ConnectionStateBanner />
    <ConversionBanner />
  </>
);
