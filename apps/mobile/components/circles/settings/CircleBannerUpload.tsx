import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Image } from "expo-image";
import { Pencil } from "lucide-react-native";
import { ActivityIndicator, Pressable, View } from "react-native";
import { GlassSurface } from "@/components/GlassButton";
import { FormField } from "@/components/native/FormField";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";

const BANNER_ASPECT = 3;
const EDIT_BADGE_SIZE = 36;

export interface CircleBannerUploadProps {
  bannerSource: { uri: string; headers?: Record<string, string> };
  circleName: string;
  canManage: boolean;
  pending: boolean;
  onPress: () => void;
}

export const CircleBannerUpload = ({
  bannerSource,
  circleName,
  canManage,
  pending,
  onPress,
}: CircleBannerUploadProps) => {
  const theme = useTheme();

  return (
    <FormField label={m.settings_circle_general_banner_title()}>
      <Pressable
        testID="circleSettingsBannerButton"
        onPress={onPress}
        disabled={!canManage || pending}
        accessibilityRole={canManage ? "button" : "image"}
        accessibilityLabel={m.mobile_circle_banner_named({ name: circleName })}
        accessibilityHint={canManage ? m.settings_circle_general_banner_upload() : undefined}
        accessibilityState={{ busy: pending }}
        className="w-full overflow-hidden rounded-xl border border-border bg-muted active:opacity-80"
        style={{ aspectRatio: BANNER_ASPECT, borderCurve: "continuous" }}
      >
        <Image
          source={bannerSource}
          contentFit="cover"
          transition={150}
          style={{ height: "100%", width: "100%" }}
        />
        {canManage ? (
          <View pointerEvents="none" className="absolute top-2 right-2">
            <GlassSurface
              radius={EDIT_BADGE_SIZE / 2}
              className="items-center justify-center"
              style={{ height: EDIT_BADGE_SIZE, width: EDIT_BADGE_SIZE }}
            >
              <View
                className="items-center justify-center"
                style={{ height: EDIT_BADGE_SIZE, width: EDIT_BADGE_SIZE }}
              >
                {pending ? (
                  <ActivityIndicator size="small" color={theme.foreground} />
                ) : (
                  <Icon icon={Pencil} size={15} tone="label" strokeWidth={1.75} />
                )}
              </View>
            </GlassSurface>
          </View>
        ) : null}
      </Pressable>
      <Text className="mt-2 text-[13px] text-muted-foreground leading-[18px]">
        {m.settings_circle_general_banner_description()}
      </Text>
      {canManage ? (
        <Text className="text-[13px] text-muted-foreground leading-[18px]">
          {m.settings_circle_general_banner_recommended_size()}
        </Text>
      ) : null}
    </FormField>
  );
};
