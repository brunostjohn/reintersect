import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useState } from "react";
import { ListError } from "@/components/ListError";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedMessage } from "@/components/settings/GroupedRows";
import { InviteEmailField } from "@/components/settings/InviteEmailField";
import { InviteRow } from "@/components/settings/InviteRow";
import { normalizeInviteEmail } from "@/components/settings/inviteEmailChips";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useInviteActions } from "@/hooks/settings/useInviteActions";
import { useMe } from "@/hooks/useMe";
import { auth } from "@/lib/auth";

const emailSet = (emails: ReadonlyArray<string | null | undefined>) =>
  new Set(
    emails
      .filter((email): email is string => typeof email === "string" && email.length > 0)
      .map(normalizeInviteEmail),
  );

export default function InvitesSettingsScreen() {
  const { isAdminOrOwner } = useMe();

  return (
    <SettingsScaffold testID="settingsInvitesScreen" title={m.common_labels_invites()}>
      {isAdminOrOwner ? (
        <InvitesContent />
      ) : (
        <GroupedMessage>
          {m.mobile_settings_invites_only_workspace_admins_can_manage()}
        </GroupedMessage>
      )}
    </SettingsScaffold>
  );
}

const InvitesContent = () => {
  const [listAttempt, setListAttempt] = useState(0);
  const { data: session } = auth.useSession();
  const [members] = useQuery(queries.orgs.orgMembers({ search: undefined }));
  const [invitations] = useQuery(queries.orgs.pendingInvitations({ search: undefined }));
  const { cancelInvite, resendInvite, sendInvites, sending } = useInviteActions();

  return (
    <>
      <InviteEmailField
        sending={sending}
        onSend={sendInvites}
        constraints={{
          currentUserEmail: normalizeInviteEmail(session?.user.email ?? ""),
          memberEmails: emailSet((members ?? []).map((member) => member.user?.email)),
          pendingInviteEmails: emailSet((invitations ?? []).map((invite) => invite.email)),
        }}
      />
      <PendingInvitations
        key={listAttempt}
        onRetry={() => setListAttempt((attempt) => attempt + 1)}
        onResend={resendInvite}
        onCancel={cancelInvite}
      />
    </>
  );
};

interface PendingInvitationsProps {
  onRetry: () => void;
  onResend: ReturnType<typeof useInviteActions>["resendInvite"];
  onCancel: ReturnType<typeof useInviteActions>["cancelInvite"];
}

const PendingInvitations = ({ onRetry, onResend, onCancel }: PendingInvitationsProps) => {
  const [invitations, details] = useQuery(queries.orgs.pendingInvitations({ search: undefined }));
  const isEmpty = details.type === "complete" && invitations.length === 0;

  if (details.type === "unknown" && invitations.length === 0) return null;
  if (isEmpty) {
    return (
      <Text className="mx-4 mt-8 text-[15px] text-muted-foreground leading-5">
        {m.settings_workspace_invites_empty()}
      </Text>
    );
  }

  return (
    <InsetGroup header={m.ui_tool_status_pending()}>
      {details.type === "error" ? (
        <ListError
          message={m.common_feedback_check_connection_then_try_again()}
          action={{ label: m.common_actions_retry(), onPress: onRetry }}
        />
      ) : null}
      {invitations.map((invitation, index) => (
        <InviteRow
          key={invitation.id}
          invitation={invitation}
          separator={index < invitations.length - 1}
          onResend={() => {
            void onResend(invitation);
          }}
          onCancel={() => onCancel(invitation)}
        />
      ))}
    </InsetGroup>
  );
};
