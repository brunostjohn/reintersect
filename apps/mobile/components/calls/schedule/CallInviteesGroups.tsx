import type { RefObject } from "react";
import type { ScrollView } from "react-native";
import type { GuestEmails } from "@/components/calls/schedule/useGuestEmails";
import type { InviteChip } from "@/components/settings/inviteEmailChips";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { UserPlus, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { CircleAddMemberSheet } from "@/components/circles/CircleAddMemberSheet";
import { FormField } from "@/components/native/FormField";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { memberDisplayName } from "@/lib/people";

const ERROR_SCROLL_MARGIN = 24;

const FIELD_CLASS =
  "min-h-11 flex-row flex-wrap content-center items-center gap-1.5 rounded-md border px-3 py-1.5";

const MemberChip = ({ memberId }: { memberId: string }) => {
  const [person] = useQuery(queries.people.person({ memberId }));

  return (
    <View className="h-7 flex-row items-center gap-1.5 rounded-full bg-muted pr-2.5 pl-1">
      <AvatarWrapper memberId={memberId} className="size-5" />
      <Text numberOfLines={1} className="max-w-40 font-medium text-[13px] leading-[18px]">
        {memberDisplayName(person?.user)}
      </Text>
    </View>
  );
};

export interface CallMembersGroupProps {
  header: string;
  emptyMessage: string;
  teamSlug: string;
  memberIds: ReadonlyArray<string>;
  excludedMemberIds: ReadonlySet<string>;
  disabled: boolean;
  onChange: (memberIds: ReadonlyArray<string>) => void;
}

export const CallMembersGroup = ({
  header,
  emptyMessage,
  teamSlug,
  memberIds,
  excludedMemberIds,
  disabled,
  onChange,
}: CallMembersGroupProps) => {
  const [picking, setPicking] = useState(false);
  const [orgMembers] = useQuery(queries.orgs.orgMembers({ search: undefined }));
  const [circleMembers] = useQuery(
    queries.circles.members({ circleSlug: teamSlug, searchValue: undefined }),
  );
  const inCircle = new Set((circleMembers ?? []).map(({ memberId }) => memberId));
  const excluded = new Set([
    ...excludedMemberIds,
    ...(orgMembers ?? []).flatMap(({ id }) => (inCircle.has(id) ? [] : [id])),
  ]);

  return (
    <FormField label={header}>
      <Pressable
        testID="callInviteMembersRow"
        accessibilityRole="button"
        accessibilityLabel={header}
        accessibilityHint={m.circles_actions_add_members()}
        disabled={disabled}
        onPress={() => setPicking(true)}
        className={cn(FIELD_CLASS, "border-input active:opacity-70", disabled && "opacity-50")}
      >
        {memberIds.map((memberId) => (
          <MemberChip key={memberId} memberId={memberId} />
        ))}
        {memberIds.length === 0 ? (
          <Text className="flex-1 font-sans text-[16px] text-muted-foreground">
            {m.circles_actions_add_members()}
          </Text>
        ) : (
          <View className="flex-1" />
        )}
        <Icon icon={UserPlus} size={18} tone="secondary" />
      </Pressable>
      <CircleAddMemberSheet
        visible={picking}
        title={m.circles_actions_add_members()}
        emptyMessage={emptyMessage}
        excludedMemberIds={excluded}
        initialSelection={memberIds}
        onConfirm={(next) => {
          setPicking(false);
          onChange(next);
        }}
        onClose={() => setPicking(false)}
      />
    </FormField>
  );
};

const EmailChip = ({ chip, onRemove }: { chip: InviteChip; onRemove: () => void }) => {
  const valid = chip.status === "valid";

  return (
    <Pressable
      onPress={onRemove}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={
        valid
          ? m.settings_workspace_invite_chip_remove({ email: chip.email })
          : m.settings_workspace_invite_chip_remove_invalid({ email: chip.email })
      }
      className={cn(
        "h-7 max-w-full flex-row items-center gap-1 rounded-full pr-2 pl-2.5 active:opacity-60",
        valid ? "bg-muted" : "border border-destructive bg-destructive/10",
      )}
    >
      <Text
        numberOfLines={1}
        className={cn(
          "shrink font-medium text-[13px] leading-[18px]",
          valid ? "text-foreground" : "text-destructive",
        )}
      >
        {chip.email}
      </Text>
      <Icon icon={X} size={13} tone={valid ? "secondary" : "destructive"} strokeWidth={2.5} />
    </Pressable>
  );
};

export interface CallGuestEmailsGroupProps {
  header: string;
  note?: string;
  guests: GuestEmails;
  disabled: boolean;
  tooManyError?: string;
  scrollRef?: RefObject<ScrollView | null>;
  scrollTopClearance?: number;
  scrollTargetY?: number;
}

export const CallGuestEmailsGroup = ({
  header,
  note,
  guests,
  disabled,
  tooManyError,
  scrollRef,
  scrollTopClearance = ERROR_SCROLL_MARGIN,
  scrollTargetY,
}: CallGuestEmailsGroupProps) => {
  const theme = useTheme();
  const [fieldY, setFieldY] = useState(0);
  const errors = guests.tooMany && tooManyError ? [...guests.errors, tooManyError] : guests.errors;
  const errorText = errors.join("\n");
  const invalid = errorText !== "";

  useEffect(() => {
    if (errorText === "") return;
    scrollRef?.current?.scrollTo({
      y: (scrollTargetY ?? fieldY) - scrollTopClearance,
      animated: true,
    });
  }, [errorText, fieldY, scrollRef, scrollTopClearance, scrollTargetY]);

  return (
    <View onLayout={(event) => setFieldY(event.nativeEvent.layout.y)}>
      <FormField
        label={header}
        helper={note}
        error={invalid ? errorText : undefined}
        testID="callInviteEmails"
      >
        <View
          className={cn(
            FIELD_CLASS,
            invalid ? "border-destructive" : "border-input",
            disabled && "opacity-50",
          )}
        >
          {guests.chips.map((chip) => (
            <EmailChip
              key={`${chip.status}-${chip.email}`}
              chip={chip}
              onRemove={() => guests.remove(chip)}
            />
          ))}
          <TextInput
            testID="callInviteEmailInput"
            value={guests.input}
            onChangeText={guests.change}
            onBlur={() => {
              guests.commit();
            }}
            onSubmitEditing={() => {
              guests.commit();
            }}
            editable={!disabled}
            placeholder={
              guests.chips.length === 0 ? m.mobile_settings_invites_email_placeholder() : undefined
            }
            placeholderTextColor={theme.mutedForeground}
            selectionColor={theme.foreground}
            cursorColor={theme.foreground}
            accessibilityLabel={header}
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
            returnKeyType="done"
            submitBehavior="submit"
            textAlignVertical="center"
            className="h-8 min-w-36 flex-1 py-0 font-sans text-[16px] text-foreground"
          />
        </View>
      </FormField>
    </View>
  );
};
