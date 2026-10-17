import type { ReactNode } from "react";
import type { MemberProfileView, ProfileCardPerson, ProfileCardVariant } from "./types";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { GLASS_SHEET_GRABBER_CLEARANCE } from "@/components/native/GlassSheet";
import { avatarRung } from "@/lib/apolloCdn";
import { sharedEmail } from "./memberProfile";
import { ProfileBanner } from "./ProfileBanner";
import { ProfileContactRows } from "./ProfileContactRows";
import { ProfileLinkChips } from "./ProfileLinkChips";
import { StatusBubble } from "./StatusBubble";

const BANNER_AVATAR_SIZE = 64;
const COMPACT_AVATAR_SIZE = 48;

interface HeaderLayout {
  readonly gutter: number;
  readonly body: string;
  readonly avatarRow: string;
  readonly compact: string;
  readonly topClearance: number;
}

export const PROFILE_HEADER_LAYOUTS = {
  card: {
    gutter: 12,
    body: "relative gap-3 px-3 pt-10 pb-3",
    avatarRow: "absolute inset-x-3 -top-8 h-16 flex-row items-center gap-3",
    compact: "gap-3 p-3",
    topClearance: 0,
  },
  sheet: {
    gutter: 16,
    body: "relative gap-3 px-4 pt-10 pb-4",
    avatarRow: "absolute inset-x-4 -top-8 h-16 flex-row items-center gap-3",
    compact: "gap-3 p-4",
    topClearance: GLASS_SHEET_GRABBER_CLEARANCE,
  },
} satisfies Record<ProfileCardVariant, HeaderLayout>;

export interface MemberProfileHeaderProps {
  memberId: string;
  person: ProfileCardPerson;
  profile: MemberProfileView | null;
  variant?: ProfileCardVariant;
  children?: ReactNode;
}

interface ProfileIdentityProps {
  person: ProfileCardPerson;
}

const ProfileIdentity = ({ person }: ProfileIdentityProps) => {
  const subtitle = person.subtitle?.trim() || null;

  return (
    <View className="min-w-0">
      <Text
        accessibilityRole="header"
        className="font-semibold text-[15px] text-foreground leading-5"
        numberOfLines={2}
      >
        {userDisplayName(person.user, "")}
      </Text>
      {subtitle ? (
        <Text className="mt-0.5 text-muted-foreground text-xs leading-4" numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
};

interface ProfileAboutProps {
  profile: MemberProfileView | null;
}

const ProfileAbout = ({ profile }: ProfileAboutProps) => {
  const bio = profile?.bio?.trim() || null;

  return (
    <>
      {bio ? <Text className="text-[13px] text-foreground/90 leading-5">{bio}</Text> : null}
      <ProfileLinkChips links={profile?.links ?? []} />
      <ProfileContactRows email={sharedEmail(profile)} phone={profile?.phone ?? null} />
    </>
  );
};

export const MemberProfileHeader = ({
  memberId,
  person,
  profile,
  variant = "card",
  children,
}: MemberProfileHeaderProps) => {
  const [failedBanner, setFailedBanner] = useState<string | null>(null);
  const storedBanner = profile?.bannerImage ?? null;
  const bannerImage = storedBanner !== null && failedBanner !== storedBanner ? storedBanner : null;
  const layout = PROFILE_HEADER_LAYOUTS[variant];

  if (bannerImage !== null) {
    return (
      <ProfileBanner
        bannerImage={bannerImage}
        bannerAccent={profile?.bannerAccent ?? null}
        gutter={layout.gutter}
        onError={() => setFailedBanner(bannerImage)}
      >
        <View className={layout.body}>
          <View className={layout.avatarRow}>
            <AvatarWrapper
              memberId={memberId}
              presence
              size={BANNER_AVATAR_SIZE}
              imageWidth={avatarRung(BANNER_AVATAR_SIZE)}
              className="size-16"
            />
            <StatusBubble memberId={memberId} tail="left" className="shrink" />
          </View>
          <ProfileIdentity person={person} />
          <ProfileAbout profile={profile} />
          {children}
        </View>
      </ProfileBanner>
    );
  }

  return (
    <View className={layout.compact} style={{ marginTop: layout.topClearance }}>
      <View className="min-w-0 flex-row items-center gap-3">
        <AvatarWrapper
          memberId={memberId}
          presence
          size={COMPACT_AVATAR_SIZE}
          className="size-12"
        />
        <View className="min-w-0 flex-1">
          <ProfileIdentity person={person} />
        </View>
      </View>
      <StatusBubble memberId={memberId} tail="top" className="self-start" />
      <ProfileAbout profile={profile} />
      {children}
    </View>
  );
};
