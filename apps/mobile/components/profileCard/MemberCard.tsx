import type { MemberProfileView, ProfileCardPerson, ProfileCardVariant } from "./types";
import { m } from "@reintersect/copy/messages";
import { Skeleton, Text } from "@reintersect/ui-react-native";
import { Clock, MessageCircle, UserPen } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { useMyMemberId } from "@/lib/member";
import { MemberAvailability } from "./MemberAvailability";
import { MemberProfileHeader, PROFILE_HEADER_LAYOUTS } from "./MemberProfileHeader";
import { useMemberLocalTime } from "./useMemberLocalTime";

const SHEET_LAYOUT = PROFILE_HEADER_LAYOUTS.sheet;

export const MemberSheetSkeleton = () => (
  <View
    accessible
    accessibilityLabel={m.common_status_loading()}
    className={SHEET_LAYOUT.compact}
    style={{ marginTop: SHEET_LAYOUT.topClearance }}
  >
    <View className="flex-row items-center gap-3">
      <Skeleton className="size-12 shrink-0 rounded-full" />
      <View className="min-w-0 flex-1">
        <View className="h-5 justify-center">
          <Skeleton className="h-3.5 w-32" />
        </View>
        <View className="mt-0.5 h-4 justify-center">
          <Skeleton className="h-3 w-24" />
        </View>
      </View>
    </View>
    <View className="h-5 flex-row items-center gap-2">
      <View className="size-4 shrink-0 items-center justify-center">
        <Skeleton className="size-2.5 rounded-full" />
      </View>
      <Skeleton className="h-3 w-16" />
    </View>
    <Skeleton className="h-8 w-full rounded-md" />
  </View>
);

export interface MemberCardProps {
  memberId: string;
  person: ProfileCardPerson;
  profile: MemberProfileView | null;
  variant?: ProfileCardVariant;
  onPrimary?: () => void;
}

export const MemberCard = ({
  memberId,
  person,
  profile,
  variant = "card",
  onPrimary,
}: MemberCardProps) => {
  const isSelf = memberId === useMyMemberId();
  const localTime = useMemberLocalTime({ isSelf, timeZone: person.timeZone });

  return (
    <MemberProfileHeader memberId={memberId} person={person} profile={profile} variant={variant}>
      <View className="gap-1.5">
        {localTime ? (
          <View className="min-w-0 flex-row items-center gap-2">
            <View className="size-4 shrink-0 items-center justify-center">
              <Icon icon={Clock} size={14} tone="secondary" />
            </View>
            <Text
              className="min-w-0 shrink text-[13px] text-muted-foreground tabular-nums leading-5"
              numberOfLines={1}
            >
              {m.member_card_local_time({ time: localTime })}
            </Text>
          </View>
        ) : null}
        <MemberAvailability memberId={memberId} />
      </View>
      <SettingsButton
        testID="memberCardPrimary"
        label={isSelf ? m.member_card_edit_profile() : m.member_card_message()}
        icon={isSelf ? UserPen : MessageCircle}
        variant="default"
        size="sm"
        className="w-full"
        onPress={() => onPrimary?.()}
      />
    </MemberProfileHeader>
  );
};
