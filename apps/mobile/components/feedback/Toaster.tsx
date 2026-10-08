import { Text } from "@reintersect/ui-react-native";
import { CircleAlert, CircleCheck } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import Animated, { FadeInDown, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/native/Icon";
import { useStatusColor } from "@/hooks/useStatusColor";
import { subscribeToToasts, type Toast } from "@/lib/toast";

const AUTO_DISMISS_MS = 3500;
const NAVIGATION_BAR_HEIGHT = 44;
const TOAST_GAP = 8;

const TOAST_SURFACE_STYLE = {
  borderCurve: "continuous",
  boxShadow: "0 6px 20px rgba(0, 0, 0, 0.12)",
} as const;

const ToastGlyph = ({ kind }: { kind: Toast["kind"] }) => {
  const success = useStatusColor("success");

  if (kind === "loading") return <ActivityIndicator size="small" />;
  return kind === "success" ? (
    <Icon icon={CircleCheck} size={20} color={success} />
  ) : (
    <Icon icon={CircleAlert} size={20} tone="destructive" />
  );
};

export const Toaster = () => {
  const insets = useSafeAreaInsets();
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(
    () =>
      subscribeToToasts((toast) => {
        const remove = () =>
          setToasts((current) => current.filter((entry) => entry.id !== toast.id));

        setToasts((current) => [...current, toast]);
        if (toast.kind === "loading") void toast.until.then(remove, remove);
        else setTimeout(remove, AUTO_DISMISS_MS);
      }),
    [],
  );

  const dismiss = (id: number) => {
    setToasts((current) => current.filter((entry) => entry.id !== id));
  };

  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 top-0 items-center gap-2 px-6"
      style={{ paddingTop: insets.top + NAVIGATION_BAR_HEIGHT + TOAST_GAP }}
    >
      {toasts.map((toast) => (
        <Animated.View
          key={toast.id}
          entering={FadeInDown.springify().duration(200)}
          exiting={FadeOutUp.duration(150)}
        >
          <Pressable
            testID="toast"
            accessibilityRole="alert"
            onPress={() => dismiss(toast.id)}
            className="min-h-11 max-w-full flex-row items-center gap-2.5 rounded-[22px] border border-border bg-popover px-4 py-2.5"
            style={TOAST_SURFACE_STYLE}
          >
            <ToastGlyph kind={toast.kind} />
            <View className="min-w-0 shrink">
              <Text className="font-semibold text-subhead">{toast.title}</Text>
              {toast.detail ? (
                <Text className="text-footnote text-muted-foreground">{toast.detail}</Text>
              ) : null}
            </View>
          </Pressable>
        </Animated.View>
      ))}
    </View>
  );
};
