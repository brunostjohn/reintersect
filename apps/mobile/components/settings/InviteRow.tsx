import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Mail } from "lucide-react-native";
import { Icon } from "@/components/native/Icon";
import { ActionMenuRow } from "@/components/settings/agents/ActionMenuRow";
import { memberRoleLabel } from "@/components/settings/MemberRow";
import { confirmDestructive } from "@/lib/confirm";

export type InvitationRow = QueryResultType<typeof queries.orgs.pendingInvitations>[number];

const SECOND_MS = 1000;
const HOUR_MS = 60 * 60 * SECOND_MS;
const DAY_MS = 24 * HOUR_MS;
const LEADING_COLUMN = 36;

const inviteExpiry = (expiresAt: number | Date) => {
  const expiresAtMs = expiresAt instanceof Date ? expiresAt.getTime() : expiresAt;
  const timeLeft = expiresAtMs - Date.now();
  if (timeLeft <= 0) return m.mobile_invite_expired();

  if (timeLeft < DAY_MS) {
    const hours = Math.ceil(timeLeft / HOUR_MS);
    return m.mobile_invite_expires_hours({ hours });
  }

  const days = Math.ceil(timeLeft / DAY_MS);
  return m.mobile_invite_expires_days({ days });
};

export const confirmCancelInvite = (email: string, onConfirm: () => void) => {
  confirmDestructive({
    cancelLabel: m.settings_workspace_invite_keep(),
    confirmLabel: m.settings_workspace_invite_cancel(),
    message: m.mobile_invite_cancel_description({ email }),
    onConfirm,
    title: m.settings_workspace_invite_cancel_title(),
  });
};

export interface InviteRowProps {
  invitation: InvitationRow;
  separator: boolean;
  onResend: () => void;
  onCancel: () => void;
}

export const InviteRow = ({ invitation, separator, onResend, onCancel }: InviteRowProps) => (
  <ActionMenuRow
    testID={`settingsInviteRow-${invitation.id}`}
    title={invitation.email}
    subtitle={inviteExpiry(invitation.expiresAt)}
    leading={<Icon icon={Mail} size={16} tone="secondary" />}
    leadingWidth={LEADING_COLUMN}
    trailing={
      <Text className="text-[13px] text-muted-foreground">{memberRoleLabel(invitation.role)}</Text>
    }
    items={[
      {
        label: m.settings_workspace_invite_resend(),
        onPress: onResend,
        icon: "send",
      },
      {
        destructive: true,
        label: m.settings_workspace_invite_cancel(),
        onPress: onCancel,
        icon: "trash",
      },
    ]}
    menuLabel={m.settings_workspace_members_open_menu()}
    separator={separator}
  />
);
