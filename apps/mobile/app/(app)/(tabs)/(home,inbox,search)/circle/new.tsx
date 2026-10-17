import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { Stack, useLocalSearchParams } from "expo-router";
import { Pressable, View } from "react-native";
import { CircleKindOptions } from "@/components/circles/newCircle/CircleKindOptions";
import { PrivateCircleSwitch } from "@/components/circles/newCircle/PrivateCircleSwitch";
import { useNewCircleCopy } from "@/components/circles/newCircle/useNewCircleCopy";
import { useNewCircleForm } from "@/components/circles/newCircle/useNewCircleForm";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { TextField } from "@/components/native/TextField";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useTheme } from "@/hooks/useTheme";

const EXTERNAL_PARAM_VALUES: ReadonlyArray<string> = ["true", "1"];

export default function NewCircleScreen() {
  const params = useLocalSearchParams<{ external?: string }>();
  const external = Array.contains(EXTERNAL_PARAM_VALUES, params.external ?? "");
  const form = useNewCircleForm(external);
  const copy = useNewCircleCopy(external);
  const theme = useTheme();
  const { pickEmoji } = useEmojiPicker();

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
      <SettingsScaffold testID="newCircleScreen" title={copy.title} backDisabled={form.pending}>
        <Text className="mx-4 mt-4 text-muted-foreground text-sm">{copy.description}</Text>

        <View className="mx-4 mt-6 gap-2">
          <Text className="font-medium text-sm">{m.common_forms_name()}</Text>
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
              placeholder={copy.namePlaceholder}
              accessibilityLabel={m.common_forms_name()}
              autoCapitalize="sentences"
              returnKeyType="done"
              editable={!form.pending}
              containerClassName="flex-1"
            />
          </View>
          {form.nameError === undefined ? null : (
            <Text
              accessibilityLiveRegion="polite"
              className="font-medium text-destructive text-sm"
              testID="newCircleNameError"
            >
              {form.nameError}
            </Text>
          )}
          {form.urlPreview === undefined ? null : (
            <Text
              accessibilityLiveRegion="polite"
              className="text-muted-foreground text-sm"
              testID="newCircleUrlPreview"
            >
              {m.sidebar_circles_form_url_preview({ slug: form.urlPreview })}
            </Text>
          )}
        </View>

        {form.kindChoice ? (
          <CircleKindOptions value={form.kind} onChange={form.setKind} disabled={form.pending} />
        ) : null}

        <PrivateCircleSwitch
          value={form.isPrivate}
          onChange={form.setIsPrivate}
          disabled={form.pending}
        />

        {external ? (
          <Text className="mx-4 mt-6 text-muted-foreground text-sm" testID="newCircleNextStep">
            {m.connect_sidebar_create_external_next_step()}
          </Text>
        ) : null}
      </SettingsScaffold>
    </>
  );
}
