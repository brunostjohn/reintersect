import type { CircleMemberRow } from "@/components/circles/settings/memberMenu";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { UserPlus } from "lucide-react-native";
import { Icon } from "@/components/native/Icon";
import { InsetGroup } from "@/components/native/InsetGroup";
import { MemberRow } from "@/components/settings/MemberRow";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { memberDisplayName } from "@/lib/people";

export interface MembersSectionProps {
  members: CircleMemberRow[];
  myMemberId: string | undefined;
  canManage: boolean;
  canAddMembers: boolean;
  onAddMember: () => void;
  menuFor: (row: CircleMemberRow) => NativeDropdownItem[];
}

export const MembersSection = ({
  members,
  myMemberId,
  canManage,
  canAddMembers,
  onAddMember,
  menuFor,
}: MembersSectionProps) => (
  <InsetGroup className="mt-6">
    {canAddMembers ? (
      <SettingsItem
        testID="circleSettingsAddMember"
        title={m.circles_actions_add_members()}
        leading={<Icon icon={UserPlus} size={16} tone="label" />}
        leadingWidth={36}
        separator={members.length > 0}
        size="regular"
        onPress={onAddMember}
      />
    ) : null}
    {members.map((row, index) => {
      const isMe = row.memberId === myMemberId;
      const actionable = canManage && !isMe && row.role !== "owner";
      return (
        <MemberRow
          key={row.id}
          testID={`memberRow-${row.memberId}`}
          memberId={row.memberId}
          name={memberDisplayName(row.member?.user)}
          email={row.member?.user?.email}
          role={row.role}
          isMe={isMe}
          menuItems={actionable ? menuFor(row) : []}
          separator={index < members.length - 1}
        />
      );
    })}
  </InsetGroup>
);
