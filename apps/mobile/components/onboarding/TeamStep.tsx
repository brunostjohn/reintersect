import type { SetupStepProps } from "@/components/onboarding/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { View } from "react-native";
import { OnboardingStepLayout } from "@/components/onboarding/OnboardingStepLayout";
import { InviteEmailInput } from "@/components/settings/InviteEmailField";
import { normalizeInviteEmail } from "@/components/settings/inviteEmailChips";
import { useInviteEmailDraft } from "@/components/settings/useInviteEmailDraft";
import { useInviteActions } from "@/hooks/settings/useInviteActions";
import { auth } from "@/lib/auth";

const emailSet = (emails: ReadonlyArray<string | null | undefined>) =>
  new Set(
    Array.filterMap(emails, (email) =>
      Option.fromNullable(email).pipe(
        Option.filter((value) => value.length > 0),
        Option.map(normalizeInviteEmail),
      ),
    ),
  );

export const TeamStep = ({ steps, onContinue, onSkip }: SetupStepProps) => {
  const { data: session } = auth.useSession();
  const [org] = useQuery(queries.orgs.current());
  const [members] = useQuery(queries.orgs.orgMembers({ search: undefined }));
  const [invitations] = useQuery(queries.orgs.pendingInvitations({ search: undefined }));
  const { sendInvites, sending } = useInviteActions();
  const claimedDomain = org?.emailDomain ?? "";
  const autoJoin = claimedDomain.length > 0 && org?.letUsersJoinByDomain === true;

  const send = async (emails: ReadonlyArray<string>) => {
    const outcome = await sendInvites(emails);
    if (outcome !== null && outcome.invited > 0 && outcome.failedEmails.length === 0) onContinue();
    return outcome;
  };
  const draft = useInviteEmailDraft({
    constraints: {
      currentUserEmail: normalizeInviteEmail(session?.user.email ?? ""),
      memberEmails: emailSet((members ?? []).map((member) => member.user?.email)),
      pendingInviteEmails: emailSet((invitations ?? []).map((invite) => invite.email)),
    },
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
