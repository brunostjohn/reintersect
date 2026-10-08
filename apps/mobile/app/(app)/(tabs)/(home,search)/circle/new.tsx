import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { TEAM_DESCRIPTION_MAX_LENGTH } from "@reintersect/zero";
import { Stack } from "expo-router";
import { Pressable, View } from "react-native";
import { NewCircleMembersGroup } from "@/components/circles/settings/NewCircleMembersGroup";
import { useNewCircleForm } from "@/components/circles/settings/useNewCircleForm";
import { VisibilityOptions } from "@/components/circles/VisibilityOption";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { FormField } from "@/components/native/FormField";
import { TextField } from "@/components/native/TextField";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useTheme } from "@/hooks/useTheme";

export default function NewCircleScreen() {
  const form = useNewCircleForm();
  const theme = useTheme();
  const { pickEmoji } = useEmojiPicker();
  const slugTaken = form.taken && !form.pending;

  return (
    <>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          variant={form.submittable ? "prominent" : "plain"}
          tintColor={form.submittable ? theme.brand : theme.tertiary}
          disabled={!form.submittable}
          accessibilityLabel={m.mobile_circle_new_create_circle()}
          onPress={() => {
            void form.submit();
          }}
        >
          {m.sidebar_circles_form_create()}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <SettingsScaffold
        testID="newCircleScreen"
        title={m.mobile_circle_new_new_circle()}
        backDisabled={form.pending}
      >
        <FormField label={m.common_forms_name()}>
          <View className="flex-row items-center gap-2">
            <Pressable
              testID="newCircleEmojiButton"
              onPress={() => pickEmoji((native) => form.setEmoji(native))}
              disabled={form.pending}
              accessibilityRole="button"
              accessibilityLabel={m.mobile_circle_new_pick_an_emoji()}
              className="size-11 items-center justify-center rounded-md border border-input active:bg-muted"
              style={{ borderCurve: "continuous" }}
            >
              <Text className="text-xl">{form.emoji}</Text>
            </Pressable>
            <TextField
              testID="newCircleNameInput"
              value={form.name}
              onChangeText={form.setName}
              placeholder={m.mobile_circle_new_my_circle()}
              accessibilityLabel={m.common_forms_name()}
              autoCapitalize="sentences"
              returnKeyType="done"
              editable={!form.pending}
              containerClassName="flex-1"
            />
          </View>
        </FormField>

        <FormField
          label={m.sidebar_circles_form_slug_label()}
          error={
            form.slugInvalid ? m.mobile_circle_new_slug_can_only_contain_lowercase() : undefined
          }
        >
          <TextField
            testID="newCircleSlugInput"
            prefix="/"
            value={form.slug}
            onChangeText={form.setSlug}
            placeholder={m.mobile_circle_new_slug_placeholder()}
            accessibilityLabel={m.sidebar_circles_form_slug_label()}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!form.pending}
            invalid={slugTaken || form.slugInvalid}
            containerClassName="gap-0"
            trailing={
              slugTaken ? (
                <Text className="font-semibold text-[13px] text-destructive">
                  {m.sidebar_circles_form_slug_taken()}
                </Text>
              ) : null
            }
          />
        </FormField>

        <FormField
          label={m.settings_circle_description_label()}
          helper={m.settings_circle_description_help()}
        >
          <TextField
            testID="newCircleDescriptionInput"
            multiline
            value={form.description}
            onChangeText={form.setDescription}
            placeholder={m.settings_circle_description_placeholder()}
            accessibilityLabel={m.settings_circle_description_label()}
            maxLength={TEAM_DESCRIPTION_MAX_LENGTH}
            editable={!form.pending}
          />
        </FormField>

        <VisibilityOptions
          value={form.visibility}
          onChange={form.setVisibility}
          disabled={form.pending}
        />

        {form.visibility === "private" ? (
          <NewCircleMembersGroup
            memberIds={form.memberIds}
            onChange={form.setMemberIds}
            disabled={form.pending}
          />
        ) : null}
      </SettingsScaffold>
    </>
  );
}
