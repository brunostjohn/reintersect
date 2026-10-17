import type { InviteTarget, WorkspaceInviteRowData } from "./types";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import { confirmDestructive } from "@/lib/confirm";
import { eq } from "@/lib/effect/client";
import { MemberRPCClient } from "@/lib/effect/rpc";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";

interface BulkInviteOptions extends Partial<InviteTarget> {
  readonly emails: ReadonlyArray<string>;
}

interface InviteOutcomeToastOptions {
  readonly invited: number;
  readonly failed: number;
}

interface InvitationOptions {
  readonly invitationId: string;
}

const bulkInviteMembers = Effect.fnUntraced(function* (options: BulkInviteOptions) {
  const client = yield* MemberRPCClient;

  return yield* client.BulkInviteMembers({
    emails: [...options.emails],
    landingPath: options.landingPath,
    teamId: options.circleId,
  });
});

const resendInvitation = Effect.fnUntraced(function* (options: InvitationOptions) {
  const client = yield* MemberRPCClient;

  return yield* client.ResendInvitation(options);
});

const cancelInvitation = Effect.fnUntraced(function* (options: InvitationOptions) {
  const client = yield* MemberRPCClient;

  return yield* client.CancelInvitation(options);
});

const inviteOutcomeToast = ({ invited, failed }: InviteOutcomeToastOptions) => {
  if (invited > 0 && failed === 0) {
    haptics.success();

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

export const useInviteMutations = () => {
  const inviteMutation = useMutation(eq.mutationOptions({ mutationFn: bulkInviteMembers }));
  const resendMutation = useMutation(eq.mutationOptions({ mutationFn: resendInvitation }));
  const cancelMutation = useMutation(eq.mutationOptions({ mutationFn: cancelInvitation }));

  const sendInvites = async (options: BulkInviteOptions) => {
    if (inviteMutation.isPending || options.emails.length === 0) return null;

    try {
      const result = await inviteMutation.mutateAsync(options);
      const failedEmails = result.failures.map(({ email }) => email).filter(Boolean);
      const invited = result.invitations.length;

      inviteOutcomeToast({ invited, failed: failedEmails.length });

      return { failedEmails, invited };
    } catch (error) {
      captureException(error);
      showToast({
        kind: "error",
        title: m.mobile_settings_useinviteactions_couldn_t_send_invite(),
      });

      return null;
    }
  };

  const resendInvite = (invitation: WorkspaceInviteRowData) => {
    if (resendMutation.isPending) return;

    void resendMutation.mutateAsync({ invitationId: invitation.id }).then(
      () => {
        haptics.success();
        showToast({ kind: "success", title: m.settings_workspace_invite_resent_toast() });
      },
      (error: unknown) => {
        captureException(error);
        showToast({
          kind: "error",
          title: m.mobile_settings_useinviteactions_couldn_t_resend_invite(),
        });
      },
    );
  };

  const cancelInvite = (invitation: WorkspaceInviteRowData) =>
    confirmDestructive({
      title: m.settings_workspace_invite_cancel_title(),
      message: m.settings_workspace_invite_cancel_description({ email: invitation.email }),
      confirmLabel: m.settings_workspace_invite_cancel(),
      cancelLabel: m.settings_workspace_invite_keep(),
      onConfirm: () => {
        void cancelMutation.mutateAsync({ invitationId: invitation.id }).catch((error: unknown) => {
          captureException(error);
          showToast({
            kind: "error",
            title: m.mobile_settings_useinviteactions_couldn_t_cancel_invite(),
          });
        });
      },
    });

  return {
    cancelInvite,
    resendInvite,
    sendInvites,
    sending: inviteMutation.isPending,
  };
};
