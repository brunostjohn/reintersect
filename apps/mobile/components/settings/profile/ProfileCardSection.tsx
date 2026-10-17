import type { LayoutChangeEvent } from "react-native";
import type { MemberProfileView, ProfileCardPerson } from "@/components/profileCard/types";
import type { ContactChange, ProfileCardField } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { MEMBER_BANNER_ASPECT } from "@reintersect/effect/schema";
import { Skeleton, Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { Array } from "effect";
import { View } from "react-native";
import { CardFrame } from "@/components/profileCard/CardFrame";
import { MemberCard } from "@/components/profileCard/MemberCard";
import { SettingsListErrorRow } from "@/components/settings/members/SettingsListStates";
import { SettingsCard, SettingsRowDivider } from "@/components/settings/SettingsScaffold";
import { ProfileBannerField } from "./ProfileBannerField";
import { ProfileBioField } from "./ProfileBioField";
import { ProfileContactFields } from "./ProfileContactFields";
import { ProfileLinksField } from "./ProfileLinksField";
import { useSaveFailures } from "./useSaveFailures";

const CONTACT_FIELDS = ["phone", "email", "shareEmail"] as const satisfies ReadonlyArray<
  keyof ContactChange & ProfileCardField
>;

const contactFields = (change: ContactChange) =>
  Array.filter(CONTACT_FIELDS, (field) => change[field] !== undefined);

const ProfileCardSkeleton = () => (
  <SettingsCard>
    <View accessible accessibilityLabel={m.common_status_loading()} className="gap-4 p-4">
      <View className="flex-row items-center gap-4">
        <View className="min-w-0 flex-1 gap-2">
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="h-3 w-48 max-w-full" />
        </View>
        <Skeleton className="h-8 w-20 rounded-md" />
      </View>
      <Skeleton className="w-full rounded-lg" style={{ aspectRatio: MEMBER_BANNER_ASPECT }} />
    </View>
    <SettingsRowDivider />
    <View className="p-4">
      <Skeleton className="h-3.5 w-10" />
      <Skeleton className="mt-1.5 h-24 w-full rounded-md" />
    </View>
    <View className="items-center border-border border-t bg-muted/30 p-4">
      <Skeleton className="h-44 w-[296px] max-w-full rounded-xl" />
    </View>
  </SettingsCard>
);

interface ProfileCardFormProps {
  memberId: string;
  person: ProfileCardPerson;
  profile: MemberProfileView | null;
  signInEmail: string;
}

const ProfileCardForm = ({ memberId, person, profile, signInEmail }: ProfileCardFormProps) => {
  const z = useZero();
  const failures = useSaveFailures<ProfileCardField>();

  return (
    <SettingsCard>
      <ProfileBannerField bannerImage={profile?.bannerImage ?? null} />
      <SettingsRowDivider />
      <ProfileBioField
        value={profile?.bio ?? null}
        failure={failures.failure("bio")}
        onSave={(bio) =>
          failures.track(["bio"], () => z.mutate(mutators.memberProfile.update({ bio })))
        }
      />
      <SettingsRowDivider />
      <ProfileLinksField
        links={profile?.links ?? []}
        failure={failures.failure("links")}
        onSave={(links) =>
          failures.track(["links"], () => z.mutate(mutators.memberProfile.update({ links })))
        }
      />
      <SettingsRowDivider />
      <ProfileContactFields
        phone={profile?.phone ?? null}
        email={profile?.email ?? null}
        shareEmail={profile?.shareEmail ?? false}
        signInEmail={signInEmail}
        failure={failures.failure}
        onSave={(change) =>
          failures.track(contactFields(change), () =>
            z.mutate(mutators.memberProfile.updateContact(change)),
          )
        }
      />
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="items-center border-border border-t bg-muted/30 p-4"
      >
        <CardFrame className="w-[296px] max-w-full">
          <MemberCard memberId={memberId} person={person} profile={profile} />
        </CardFrame>
      </View>
    </SettingsCard>
  );
};

export interface ProfileCardSectionProps extends Omit<ProfileCardFormProps, "profile"> {
  workspaceName: string;
  onRetry: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
}

export const ProfileCardSection = ({
  workspaceName,
  onRetry,
  onLayout,
  ...form
}: ProfileCardSectionProps) => {
  const [profile, details] = useQuery(queries.memberProfile.byMember({ memberId: form.memberId }));
  const known = profile !== undefined || details.type === "complete";

  const body = () => {
    if (!known && details.type === "error") {
      return (
        <SettingsCard>
          <SettingsListErrorRow message={m.member_profile_load_failed()} onRetry={onRetry} />
        </SettingsCard>
      );
    }
    if (!known) return <ProfileCardSkeleton />;

    return <ProfileCardForm {...form} profile={profile ?? null} />;
  };

  return (
    <View onLayout={onLayout}>
      <Text accessibilityRole="header" className="mx-4 mt-8 font-medium text-[15px] leading-5">
        {m.member_profile_section_title()}
      </Text>
      <Text className="mx-4 mt-1 mb-3 text-[13px] text-muted-foreground leading-5">
        {m.mobile_status_profile_section_description({ workspace: workspaceName })}
      </Text>
      {body()}
    </View>
  );
};
