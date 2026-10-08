import type { InvitationRow } from "@/components/settings/InviteRow";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import { confirmCancelInvite } from "@/components/settings/InviteRow";
import { eq } from "@/lib/effect/client";
import { MemberRPCClient } from "@/lib/effect/rpc";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";

export interface BulkInviteOutcome {
  invited: number;
  failedEmails: string[];
}

const bulkInviteMembers = Effect.fnUntraced(function* (emails: ReadonlyArray<string>) {
  const client = yield* MemberRPCClient;
  return yield* client.BulkInviteMembers({ emails: [...emails] });
});

const resendInvitation = Effect.fnUntraced(function* (options: { invitationId: string }) {
  const client = yield* MemberRPCClient;
  return yield* client.ResendInvitation(options);
});

const cancelInvitation = Effect.fnUntraced(function* (options: { invitationId: string }) {
  const client = yield* MemberRPCClient;
  return yield* client.CancelInvitation(options);
});

const reportInviteOutcome = ({ invited, failedEmails }: BulkInviteOutcome) => {
  if (invited > 0 && failedEmails.length === 0) {
    haptics.success();
    showToast({
      kind: "success",
      title:
        invited > 1
          ? m.settings_workspace_invite_sent_many()
          : m.settings_workspace_invite_sent_one(),
    });
    return;
  }
  haptics.error();
  showToast({
    kind: "error",
    title:
      invited > 0
        ? m.settings_workspace_invite_some_failed()
        : m.settings_workspace_invite_none_sent(),
  });
};

export const useInviteActions = () => {
  const inviteMutation = useMutation(eq.mutationOptions({ mutationFn: bulkInviteMembers }));
  const resendMutation = useMutation(eq.mutationOptions({ mutationFn: resendInvitation }));
  const cancelMutation = useMutation(eq.mutationOptions({ mutationFn: cancelInvitation }));

  const sendInvites = async (emails: ReadonlyArray<string>) => {
    if (inviteMutation.isPending || emails.length === 0) return null;
    try {
      const result = await inviteMutation.mutateAsync(emails);
      const outcome = {
        failedEmails: result.failures.map(({ email }) => email).filter(Boolean),
        invited: result.invitations.length,
      };
      reportInviteOutcome(outcome);
      return outcome;
    } catch (error) {
      captureException(error);
      showToast({
        detail: m.common_feedback_please_try_again(),
        kind: "error",
        title: m.mobile_settings_useinviteactions_couldn_t_send_invite(),
      });
      return null;
    }
  };

  const resendInvite = async (invitation: InvitationRow) => {
    if (resendMutation.isPending) return;
    try {
      await resendMutation.mutateAsync({ invitationId: invitation.id });
      showToast({
        detail: m.mobile_invite_resent_to({ email: invitation.email }),
        kind: "success",
        title: m.settings_workspace_invite_resent(),
      });
    } catch (error) {
      captureException(error);
      showToast({
        detail: m.common_feedback_please_try_again(),
        kind: "error",
        title: m.mobile_settings_useinviteactions_couldn_t_resend_invite(),
      });
    }
  };

  const cancelInvite = (invitation: InvitationRow) => {
    if (cancelMutation.isPending) return;
    confirmCancelInvite(invitation.email, () => {
      cancelMutation.mutateAsync({ invitationId: invitation.id }).catch((error) => {
        captureException(error);
        showToast({
          detail: m.common_feedback_please_try_again(),
          kind: "error",
          title: m.mobile_settings_useinviteactions_couldn_t_cancel_invite(),
        });
      });
    });
  };

  return {
    cancelInvite,
    resendInvite,
    sendInvites,
    sending: inviteMutation.isPending,
  };
};
