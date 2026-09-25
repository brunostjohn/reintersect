import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/sveltekit";
import { createMutation } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { toast } from "svelte-sonner";
import { eq, MemberRPCClient } from "$lib/effect";

export interface BulkInviteMembersResult {
  readonly failures: readonly { readonly email: string; readonly reason: string }[];
  readonly invitations: readonly { readonly id: string; readonly email: string }[];
}

export const useBulkInviteMembersMutation = (
  landingPath?: () => string | undefined,
  teamId?: () => string | undefined,
) =>
  createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (emailsToInvite: string[]) {
        const client = yield* MemberRPCClient;
        return yield* client.BulkInviteMembers({
          emails: emailsToInvite,
          landingPath: landingPath?.(),
          teamId: teamId?.(),
        });
      }),
      onError: (e) => {
        captureException(e);
        toast.error(m.settings_workspace_invite_failed());
      },
    }),
  );
