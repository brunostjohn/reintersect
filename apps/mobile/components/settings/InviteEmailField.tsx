import type { InviteChip } from "@/components/settings/inviteEmailChips";
import type {
  InviteEmailDraft,
  InviteEmailFieldProps,
} from "@/components/settings/useInviteEmailDraft";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedTextField } from "@/components/settings/GroupedRows";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { useInviteEmailDraft } from "@/components/settings/useInviteEmailDraft";

const InviteChipToken = ({ chip, onRemove }: { chip: InviteChip; onRemove: () => void }) => {
  const valid = chip.status === "valid";

  return (
    <Pressable
      onPress={onRemove}
      accessibilityRole="button"
      accessibilityLabel={
        valid
          ? m.settings_workspace_invite_chip_remove({ email: chip.email })
          : m.settings_workspace_invite_chip_remove_invalid({ email: chip.email })
      }
      className={cn(
        "flex-row items-center gap-1 rounded-md px-2 py-1 active:opacity-60",
        valid ? "bg-secondary" : "bg-destructive/15",
      )}
    >
      <Text className={cn("text-sm", valid ? "text-secondary-foreground" : "text-destructive")}>
        {chip.email}
      </Text>
      <Icon icon={X} size={12} tone={valid ? "secondary" : "destructive"} />
    </Pressable>
  );
};

export const InviteEmailInput = ({ draft }: { draft: InviteEmailDraft }) => (
  <>
    <InsetGroup header={m.settings_workspace_invite_emails_label()}>
      {draft.chips.length > 0 ? (
        <View className="flex-row flex-wrap gap-1.5 px-3 pt-2.5">
          {draft.chips.map((chip) => (
            <InviteChipToken
              key={`${chip.status}-${chip.email}`}
              chip={chip}
              onRemove={() => draft.removeChip(chip)}
            />
          ))}
        </View>
      ) : null}
      <GroupedTextField
        testID="settingsInviteEmailInput"
        value={draft.input}
        onChangeText={draft.changeInput}
        onBlur={draft.commitInput}
        onSubmitEditing={draft.submit}
        editable={!draft.sending}
        placeholder={m.mobile_settings_invites_email_placeholder()}
        accessibilityLabel={m.settings_workspace_invite_emails_label()}
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        keyboardType="email-address"
        returnKeyType="send"
        submitBehavior="submit"
      />
    </InsetGroup>
    {draft.errors.length === 0 ? (
      <Text className="mx-4 mt-2 text-muted-foreground text-sm">
        {m.settings_workspace_invite_description()}
      </Text>
    ) : (
      <View className="mx-4 mt-2 gap-1">
        {draft.errors.map((error) => (
          <Text key={error} className="text-destructive text-sm">
            {error}
          </Text>
        ))}
      </View>
    )}
  </>
);

export const InviteEmailField = (props: InviteEmailFieldProps) => {
  const draft = useInviteEmailDraft(props);

  return (
    <>
      <InviteEmailInput draft={draft} />
      <View className="mx-4 mt-4 items-end">
        <SettingsButton
          testID="settingsSendInviteButton"
          label={draft.sendLabel}
          variant="default"
          disabled={!draft.canSubmit}
          onPress={draft.submit}
        />
      </View>
    </>
  );
};
