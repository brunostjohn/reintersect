import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import { ActivityIndicator, Pressable, View } from "react-native";
import { UserAvatar } from "@/components/AvatarWrapper";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { useTheme } from "@/hooks/useTheme";
import { avatarRung } from "@/lib/apolloCdn";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { createImagePickerUpload } from "@/lib/imagePickerUpload";

const updateMemberImage = Effect.fn("profile.updateMemberImage")(function* (payload: FormData) {
  const client = yield* APIClient;

  return yield* client.Members.updateMemberImage({ payload });
});

export const ProfilePhotoRow = () => {
  const theme = useTheme();
  const imageMutation = useMutation(
    eq.mutationOptions({ mutationFn: updateMemberImage, mutationKey: ["updateMemberImage"] }),
  );
  const uploading = imageMutation.isPending;

  const pickPhoto = createImagePickerUpload({
    errorTitle: m.settings_user_profile_photo_failed(),
    filename: "profile.jpg",
    upload: (payload) => imageMutation.mutateAsync(payload).catch(() => undefined),
  });
  const choose = () => {
    void pickPhoto();
  };

  return (
    <View className="flex-row items-center gap-4 p-4">
      <Pressable
        testID="settingsAvatarUploadButton"
        onPress={choose}
        disabled={uploading}
        accessibilityRole="button"
        accessibilityLabel={m.settings_user_profile_photo_change_label()}
        className="rounded-full active:opacity-70"
      >
        <UserAvatar className="size-14" imageWidth={avatarRung(56)} />
        {uploading ? (
          <View className="absolute inset-0 items-center justify-center rounded-full bg-black/40">
            <ActivityIndicator size="small" color={theme.brandForeground} />
          </View>
        ) : null}
      </Pressable>
      <View className="min-w-0 flex-1">
        <Text className="font-medium text-sm">{m.settings_user_profile_photo_title()}</Text>
        <Text className="mt-px text-[13px] text-muted-foreground leading-[18px]">
          {m.settings_user_profile_photo_hint()}
        </Text>
        {imageMutation.isError ? (
          <Text
            accessibilityLiveRegion="polite"
            className="mt-px text-[13px] text-destructive leading-[18px]"
          >
            {m.settings_user_profile_photo_failed()}
          </Text>
        ) : null}
      </View>
      <SettingsButton
        label={m.settings_user_profile_photo_change()}
        variant="secondary"
        size="sm"
        disabled={uploading}
        onPress={choose}
      />
    </View>
  );
};
