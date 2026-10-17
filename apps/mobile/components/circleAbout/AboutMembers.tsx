import type { AboutMember } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { UserPlus } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { Icon } from "@/components/native/Icon";

const AVATAR_SIZE = 24;

export interface AboutMemberRowProps {
  member: AboutMember;
  onOpen: (memberId: string) => void;
}

export const AboutMemberRow = ({ member, onOpen }: AboutMemberRowProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={member.name}
    onPress={() => onOpen(member.memberId)}
    className="min-h-9 min-w-0 flex-row items-center gap-2.5 rounded-md px-1 py-1.5 active:bg-muted/50"
  >
    <AvatarWrapper memberId={member.memberId} user={member.user} presence size={AVATAR_SIZE} />
    <Text className="min-w-0 shrink text-[13px] text-foreground leading-5" numberOfLines={1}>
      {member.name}
    </Text>
  </Pressable>
);

export interface AboutMembersSeeAllProps {
  label: string;
  onPress: () => void;
}

export const AboutMembersSeeAll = ({ label, onPress }: AboutMembersSeeAllProps) => (
  <Pressable
    accessibilityRole="link"
    onPress={onPress}
    className="h-8 justify-center self-start rounded-md px-1 active:bg-muted/50"
    testID="circleAboutAllMembers"
  >
    <Text className="text-[13px] text-muted-foreground">{label}</Text>
  </Pressable>
);

export const AboutMembersAdd = ({ onPress }: { onPress: () => void }) => (
  <Pressable
    accessibilityRole="button"
    onPress={onPress}
    className="min-h-9 flex-row items-center gap-2.5 rounded-md px-1 py-1.5 active:bg-muted/50"
    testID="circleAboutAddMember"
  >
    <View className="size-6 shrink-0 items-center justify-center">
      <Icon icon={UserPlus} size={14} tone="secondary" />
    </View>
    <Text className="text-[13px] text-muted-foreground leading-5">
      {m.circles_sidebar_add_member()}
    </Text>
  </Pressable>
);
