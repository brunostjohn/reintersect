import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import { Stack } from "expo-router";
import { useState } from "react";
import { UserAvatar } from "@/components/AvatarWrapper";
import { ImageUploadRow } from "@/components/settings/ImageUploadRow";
import { SettingsField } from "@/components/settings/SettingsField";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useDraftField } from "@/hooks/useDraftField";
import { useMe } from "@/hooks/useMe";
import { useTheme } from "@/hooks/useTheme";
import { LARGE_AVATAR_RUNG } from "@/lib/apolloCdn";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { createImagePickerUpload } from "@/lib/imagePickerUpload";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

const updateMemberImage = Effect.fnUntraced(function* (payload: FormData) {
  const client = yield* APIClient;
  return yield* client.Members.updateMemberImage({ payload });
});

export default function ProfileSettingsScreen() {
  const z = useZero();
  const { me } = useMe();
  const theme = useTheme();

  const firstName = useDraftField(me?.user?.firstName);
  const lastName = useDraftField(me?.user?.lastName);
  const [saving, setSaving] = useState(false);
  const dirty = firstName.dirty || lastName.dirty;
  const firstNameMissing = firstName.value.trim().length === 0;
  const lastNameMissing = lastName.value.trim().length === 0;
  const valid = !(firstNameMissing || lastNameMissing);

  const saveName = async () => {
    if (!(dirty && valid) || saving) return;
    const submittedFirstName = firstName.value.trim();
    const submittedLastName = lastName.value.trim();
    setSaving(true);
    try {
      const result = z.mutate(
        mutators.member.updateProfile({
          firstName: submittedFirstName,
          lastName: submittedLastName,
        }),
      );
      runMutation(result, { silent: true });
      const settled = await result.server;
      if (settled.type === "error") {
        showToast({ kind: "error", title: m.settings_user_profile_update_failed() });
        return;
      }
      firstName.acknowledge(submittedFirstName);
      lastName.acknowledge(submittedLastName);
    } catch {
      showToast({ kind: "error", title: m.settings_user_profile_update_failed() });
    } finally {
      setSaving(false);
    }
  };

  const imageMutation = useMutation(
    eq.mutationOptions({ mutationFn: updateMemberImage, mutationKey: ["updateMemberImage"] }),
  );

  const pickAvatar = createImagePickerUpload({
    errorTitle: m.mobile_settings_profile_couldn_t_update_your_photo(),
    filename: "profile.jpg",
    upload: imageMutation.mutateAsync,
  });

  return (
    <SettingsScaffold testID="settingsProfileScreen" title={m.common_labels_profile()}>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          variant={valid && !saving ? "prominent" : "plain"}
          tintColor={valid && !saving ? theme.brand : theme.tertiary}
          hidden={!dirty}
          disabled={!valid || saving}
          accessibilityLabel={m.common_actions_save()}
          onPress={() => void saveName()}
        >
          {m.common_actions_save()}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      <ImageUploadRow
        testID="settingsAvatarUploadButton"
        accessibilityLabel={m.mobile_settings_profile_change_profile_picture()}
        onPress={() => {
          void pickAvatar();
        }}
        disabled={imageMutation.isPending}
        pending={imageMutation.isPending}
        preview={<UserAvatar className="size-20" imageWidth={LARGE_AVATAR_RUNG} />}
      >
        <Text className="font-medium text-sm">{m.common_forms_profile_picture()}</Text>
        {me?.user?.email ? (
          <Text selectable className="text-muted-foreground text-sm" numberOfLines={1}>
            {me.user.email}
          </Text>
        ) : null}
      </ImageUploadRow>

      <SettingsField
        testID="settingsFirstNameInput"
        containerClassName="mt-8"
        clearButtonMode="while-editing"
        label={m.settings_user_profile_first_name()}
        description={m.settings_user_profile_display_name_description()}
        error={
          firstName.dirty && firstNameMissing
            ? m.mobile_settings_profile_first_name_required()
            : undefined
        }
        value={firstName.value}
        onChangeText={firstName.onChange}
        autoCapitalize="words"
        autoComplete="given-name"
        textContentType="givenName"
        returnKeyType="done"
        onSubmitEditing={() => void saveName()}
      />
      <SettingsField
        testID="settingsLastNameInput"
        clearButtonMode="while-editing"
        label={m.settings_user_profile_last_name()}
        error={
          lastName.dirty && lastNameMissing
            ? m.mobile_settings_profile_last_name_required()
            : undefined
        }
        value={lastName.value}
        onChangeText={lastName.onChange}
        autoCapitalize="words"
        autoComplete="family-name"
        textContentType="familyName"
        returnKeyType="done"
        onSubmitEditing={() => void saveName()}
      />
    </SettingsScaffold>
  );
}
