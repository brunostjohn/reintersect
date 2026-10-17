import type { MemberSheetTarget } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { GlassSheet } from "@/components/native/GlassSheet";
import {
  MemberEmailField,
  MemberRemoveButton,
  MemberRoleField,
  SheetSection,
} from "./MemberSheetFields";
import { memberName } from "./memberLabels";
import { useMemberActions } from "./useMemberActions";

const AVATAR_SIZE = 64;

export interface MemberSheetProps {
  target: MemberSheetTarget | null;
  open: boolean;
  onClose: () => void;
  onDismissed: () => void;
}

export const MemberSheet = ({ target, open, onClose, onDismissed }: MemberSheetProps) => {
  const actions = useMemberActions();
  const [live] = useQuery(target !== null && queries.orgs.memberRow({ id: target.member.id }));

  if (target === null) return null;

  const member = live ?? target.member;
  const { isMe } = target;
  const email = member.user?.email;

  return (
    <GlassSheet open={open} onClose={onClose} onDismiss={onDismissed} testID="settingsMemberSheet">
      <View className="px-5 pt-4 pb-6">
        <View className="flex-row items-center gap-4 pr-6">
          <AvatarWrapper memberId={member.id} user={member.user} presence size={AVATAR_SIZE} />
          <View className="min-w-0 flex-1">
            <Text accessibilityRole="header" className="font-semibold text-xl">
              {memberName(member)}
            </Text>
            {member.subtitle ? (
              <Text className="mt-0.5 text-muted-foreground text-sm">{member.subtitle}</Text>
            ) : null}
          </View>
        </View>
        <View className="mt-7 gap-6">
          {email ? (
            <SheetSection label={m.common_forms_email()}>
              <MemberEmailField email={email} />
            </SheetSection>
          ) : null}
          <SheetSection label={m.common_labels_role()}>
            <MemberRoleField
              member={member}
              isMe={isMe}
              onChange={(role) => actions.setRole(member.id, role)}
            />
          </SheetSection>
          <MemberRemoveButton
            member={member}
            isMe={isMe}
            onPress={() => actions.confirmRemoval(member, onClose)}
          />
        </View>
      </View>
    </GlassSheet>
  );
};
