import type { SetupStepProps } from "@/components/onboarding/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { View } from "react-native";
import { OnboardingStepLayout } from "@/components/onboarding/OnboardingStepLayout";
import { InviteEmailInput } from "@/components/settings/InviteEmailField";
import { inviteConstraintsOf } from "@/components/settings/members/inviteConstraints";
import { useInviteMutations } from "@/components/settings/members/useInviteMutations";
import { useInviteEmailDraft } from "@/components/settings/useInviteEmailDraft";
import { auth } from "@/lib/auth";

export const TeamStep = ({ steps, onContinue, onSkip }: SetupStepProps) => {
  const { data: session } = auth.useSession();
  const [org] = useQuery(queries.orgs.current());
  const [members] = useQuery(queries.orgs.orgMembers({ search: undefined }));
  const [invitations] = useQuery(queries.orgs.pendingInvitations({ search: undefined }));
  const { sendInvites, sending } = useInviteMutations();
  const claimedDomain = org?.emailDomain ?? "";
  const autoJoin = claimedDomain.length > 0 && org?.letUsersJoinByDomain === true;

  const send = async (emails: ReadonlyArray<string>) => {
    const outcome = await sendInvites({ emails });
    if (outcome !== null && outcome.invited > 0 && outcome.failedEmails.length === 0) onContinue();
    return outcome;
  };
  const draft = useInviteEmailDraft({
    constraints: inviteConstraintsOf({
      currentUserEmail: session?.user.email,
      members: members ?? [],
      pendingEmails: (invitations ?? []).map((invite) => invite.email),
      circleVisibility: undefined,
    }),
    onSend: send,
    sending,
  });

  return (
    <OnboardingStepLayout
      underNativeHeader
      testID="onboardingTeamStep"
      steps={steps}
      current="team"
      title={autoJoin ? m.onboarding_team_title_auto_join() : m.common_labels_invite_people()}
      description={
        autoJoin
          ? m.onboarding_team_description_auto_join({ domain: claimedDomain })
          : m.onboarding_team_description()
      }
      primary={{
        disabled: !draft.canSubmit,
        label: draft.sendLabel,
        loading: sending,
        onPress: draft.submit,
        testID: "settingsSendInviteButton",
      }}
      onSkip={onSkip}
    >
      <View className="-mx-4 -mt-8">
        <InviteEmailInput draft={draft} />
      </View>
    </OnboardingStepLayout>
  );
};
