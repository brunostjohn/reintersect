import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { MEMBER_BANNER_ASPECT } from "@reintersect/effect/schema";
import { RemoteImage, Text } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Effect, Option } from "effect";
import { ImagePlus } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { memberBannerUri } from "@/components/profileCard/memberProfile";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { useTheme } from "@/hooks/useTheme";
import { eq } from "@/lib/effect/client";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";
import { pickBannerImage, uploadMemberBanner } from "./bannerUpload";

export interface ProfileBannerFieldProps {
  bannerImage: string | null;
}

export const ProfileBannerField = ({ bannerImage }: ProfileBannerFieldProps) => {
  const z = useZero();
  const theme = useTheme();
  const headers = useAuthHeaders();
  const [pickFailed, setPickFailed] = useState(false);
  const [failedPreview, setFailedPreview] = useState<string | null>(null);
  const upload = useMutation(
    eq.mutationOptions({ mutationFn: uploadMemberBanner, mutationKey: ["updateMemberBanner"] }),
  );
  const uploading = upload.isPending;
  const failed = pickFailed || upload.isError;
  const storedSource =
    bannerImage !== null && failedPreview !== bannerImage
      ? { uri: memberBannerUri(bannerImage), headers }
      : null;
  const showLocal =
    upload.variables !== undefined && (uploading || (upload.isSuccess && bannerImage !== null));
  const source = showLocal ? { uri: upload.variables } : storedSource;

  const choose = () => {
    setPickFailed(false);
    void Effect.runPromise(
      pickBannerImage.pipe(
        Effect.map(Option.map((uri) => upload.mutate(uri))),
        Effect.catchTag("BannerPickError", (error) =>
          Effect.sync(() => {
            captureException(error.cause);
            setPickFailed(true);
          }),
        ),
      ),
    );
  };

  const remove = () => {
    upload.reset();
    void observeMutation(() => z.mutate(mutators.memberProfile.clearBanner({}))).confirmed.then(
      (removed) => {
        if (!removed) showToast({ kind: "error", title: m.member_profile_banner_remove_failed() });
      },
    );
  };

  return (
    <View className="gap-3 p-4">
      <View className="flex-row items-center gap-4">
        <View className="min-w-0 flex-1">
          <Text className="font-medium text-sm">{m.member_profile_banner_title()}</Text>
          <Text className="mt-px text-[13px] text-muted-foreground leading-[18px]">
            {m.member_profile_banner_hint()}
          </Text>
          {failed ? (
            <Text
              accessibilityLiveRegion="polite"
              className="mt-px text-[13px] text-destructive leading-[18px]"
            >
              {m.member_profile_banner_failed()}
            </Text>
          ) : null}
        </View>
        <View className="shrink-0 flex-row items-center gap-1">
          {bannerImage ? (
            <Pressable
              onPress={remove}
              disabled={uploading}
              accessibilityRole="button"
              className="h-8 justify-center rounded-md px-3 active:bg-muted"
            >
              <Text className="font-medium text-[13px] text-muted-foreground">
                {m.common_actions_remove()}
              </Text>
            </Pressable>
          ) : null}
          <SettingsButton
            testID="profileBannerUpload"
            label={
              bannerImage ? m.member_profile_banner_change() : m.member_profile_banner_upload()
            }
            variant="secondary"
            size="sm"
            disabled={uploading}
            onPress={choose}
          />
        </View>
      </View>
      <Pressable
        onPress={choose}
        disabled={uploading}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        className="w-full overflow-hidden rounded-lg bg-muted/50"
        style={{ aspectRatio: MEMBER_BANNER_ASPECT }}
      >
        {source ? (
          <RemoteImage
            source={source}
            contentFit="cover"
            style={StyleSheet.absoluteFill}
            onError={() => setFailedPreview(bannerImage)}
          />
        ) : (
          <View className="flex-1 items-center justify-center rounded-lg border border-border border-dashed">
            <Icon icon={ImagePlus} size={20} tone="secondary" />
          </View>
        )}
        {uploading ? (
          <View className="absolute inset-0 items-center justify-center bg-black/40">
            <ActivityIndicator size="small" color={theme.brandForeground} />
          </View>
        ) : null}
      </Pressable>
    </View>
  );
};
