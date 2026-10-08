import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { UserPlus } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { CircleAddMemberSheet } from "@/components/circles/CircleAddMemberSheet";
import { FormField } from "@/components/native/FormField";
import { Icon } from "@/components/native/Icon";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { memberDisplayName } from "@/lib/people";

const NO_EXCLUSIONS: ReadonlySet<string> = new Set();

export interface NewCircleMembersGroupProps {
  memberIds: ReadonlyArray<string>;
  onChange: (memberIds: ReadonlyArray<string>) => void;
  disabled: boolean;
}

const StagedMemberRow = ({ memberId, separator }: { memberId: string; separator: boolean }) => {
  const [person] = useQuery(queries.people.person({ memberId }));

  return (
    <SettingsItem
      title={memberDisplayName(person?.user)}
      subtitle={person?.user?.email ?? undefined}
      leading={<AvatarWrapper memberId={memberId} className="size-9" />}
      leadingWidth={36}
      separator={separator}
      size="regular"
    />
  );
};

export const NewCircleMembersGroup = ({
  memberIds,
  onChange,
  disabled,
}: NewCircleMembersGroupProps) => {
  const [picking, setPicking] = useState(false);

  return (
    <FormField label={m.common_labels_members()}>
      <View className="overflow-hidden rounded-xl border border-border">
        <SettingsItem
          testID="newCircleAddMembersRow"
          title={m.circles_actions_add_members()}
          leading={<Icon icon={UserPlus} size={16} tone="label" />}
          leadingWidth={36}
          separator={memberIds.length > 0}
          size="regular"
          onPress={disabled ? undefined : () => setPicking(true)}
        />
        {memberIds.map((memberId, index) => (
          <StagedMemberRow
            key={memberId}
            memberId={memberId}
            separator={index < memberIds.length - 1}
          />
        ))}
      </View>
      <CircleAddMemberSheet
        visible={picking}
        title={m.circles_actions_add_members()}
        excludedMemberIds={NO_EXCLUSIONS}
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
