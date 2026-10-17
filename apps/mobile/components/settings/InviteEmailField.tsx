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

const CHIP_CONTAINER: Record<InviteChip["status"], string> = {
  valid: "bg-secondary",
  member: "bg-primary/10",
  rejected: "bg-destructive/15",
};

const CHIP_LABEL: Record<InviteChip["status"], string> = {
  valid: "text-secondary-foreground",
  member: "text-foreground",
  rejected: "text-destructive",
};

const InviteChipToken = ({ chip, onRemove }: { chip: InviteChip; onRemove: () => void }) => {
  const rejected = chip.status === "rejected";

  return (
    <Pressable
      onPress={onRemove}
      accessibilityRole="button"
      accessibilityLabel={
        rejected
          ? m.settings_workspace_invite_chip_remove_invalid({ email: chip.email })
          : m.settings_workspace_invite_chip_remove({ email: chip.email })
      }
      className={cn(
        "flex-row items-center gap-1 rounded-md px-2 py-1 active:opacity-60",
        CHIP_CONTAINER[chip.status],
      )}
    >
      <Text className={cn("text-sm", CHIP_LABEL[chip.status])}>{chip.email}</Text>
      {chip.status === "member" ? (
        <Text className="text-[11px] text-muted-foreground">
          {m.settings_workspace_invite_chip_add_to_circle()}
        </Text>
      ) : null}
      <Icon icon={X} size={12} tone={rejected ? "destructive" : "secondary"} />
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
