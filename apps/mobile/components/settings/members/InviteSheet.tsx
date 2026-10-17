import type { InviteTarget } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { ScrollView } from "react-native";
import { NativeSheet } from "@/components/native/NativeSheet";
import { InviteEmailInput } from "@/components/settings/InviteEmailField";
import { useInviteEmailDraft } from "@/components/settings/useInviteEmailDraft";
import { auth } from "@/lib/auth";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";
import { inviteConstraintsOf } from "./inviteConstraints";
import { useAddToCircle } from "./useAddToCircle";
import { useInviteMutations } from "./useInviteMutations";

const NOTHING_FAILED = { invited: 0, failedEmails: [] };

export interface InviteSheetProps {
  visible: boolean;
  target: InviteTarget;
  onClose: () => void;
  onDismissed?: () => void;
}

export const InviteSheet = ({ visible, target, onClose, onDismissed }: InviteSheetProps) => {
  const { data: session } = auth.useSession();
  const invites = useInviteMutations();
  const circleAdditions = useAddToCircle();
  const [members] = useQuery(visible && queries.orgs.orgMembers({ search: undefined }));
  const [pending] = useQuery(visible && queries.orgs.pendingInvitations({ search: undefined }));
  const [circle, circleDetails] = useQuery(
    visible && target.circleId !== undefined && queries.circles.byId({ circleId: target.circleId }),
  );
  const circleMissing = target.circleId !== undefined && circle === undefined;
  const { sending } = invites;

  const send = async (emails: ReadonlyArray<string>, memberIds: ReadonlyArray<string>) => {
    if (circle && memberIds.length > 0) {
      circleAdditions.addToCircle({ teamSlug: circle.slug, memberIds });
    }
    if (emails.length === 0) {
      haptics.success();
      showToast({ kind: "success", title: m.settings_workspace_invite_added_to_circle() });
      onClose();

      return NOTHING_FAILED;
    }

    const outcome = await invites.sendInvites({ emails, ...target });

    if (outcome !== null && outcome.invited > 0 && outcome.failedEmails.length === 0) onClose();

    return outcome;
  };

  const draft = useInviteEmailDraft({
    sending,
    constraints: inviteConstraintsOf({
      currentUserEmail: session?.user.email,
      members: members ?? [],
      pendingEmails: (pending ?? []).map((invite) => invite.email),
      circleVisibility: circle?.visibility,
    }),
    onSend: send,
  });

  return (
    <NativeSheet
      visible={visible}
      title={m.settings_workspace_invite_title()}
      onClose={onClose}
      onDismiss={onDismissed}
      dismissible={!sending}
      cancel={{ label: m.common_actions_cancel(), onPress: onClose, testID: "inviteSheetCancel" }}
      confirm={{
        label: draft.sendLabel,
        icon: "send",
        onPress: draft.submit,
        disabled: circleMissing || !draft.canSubmit,
        testID: "settingsSendInviteButton",
      }}
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="pb-8">
        {circleMissing ? (
          <Text className="mx-4 mt-8 text-muted-foreground text-sm">
            {circleDetails.type === "complete"
              ? m.settings_workspace_invite_circle_unavailable()
              : m.settings_workspace_invite_circle_loading()}
          </Text>
        ) : (
          <InviteEmailInput draft={draft} />
        )}
        {target.landingPath ? (
          <Text className="mx-4 mt-2 text-muted-foreground text-xs">
            {m.settings_workspace_invite_landing_line()}
          </Text>
        ) : null}
        {circle ? (
          <Text className="mx-4 mt-2 text-muted-foreground text-xs">
            {m.settings_workspace_invite_target_circle({
              circleEmoji: circle.emoji,
              circleName: circle.name,
            })}
          </Text>
        ) : null}
      </ScrollView>
    </NativeSheet>
  );
};
