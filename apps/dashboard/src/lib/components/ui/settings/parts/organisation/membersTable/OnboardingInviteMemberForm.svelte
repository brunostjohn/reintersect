<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { toast } from "svelte-sonner";
  import { analytics } from "$lib/analytics";
  import InviteEmailInput from "./InviteEmailInput.svelte";
  import { useBulkInviteMembersMutation } from "./useBulkInviteMembersMutation.svelte";
  import { emptyInviteEmailConstraints, useInviteEmailChips } from "./useInviteEmailChips.svelte";

  interface Props {
    onDone: (() => void) | (() => Promise<void>);
    onFailure: (() => void) | (() => Promise<void>);
  }

  const { onDone, onFailure }: Props = $props();

  let input = $state("");
  let isNavigating = $state(false);

  const emailChips = useInviteEmailChips(emptyInviteEmailConstraints);
  const bulkInviteMembersMutation = useBulkInviteMembersMutation();
  const isBusy = $derived(bulkInviteMembersMutation.isPending || isNavigating);

  const submitInvites = async (emailsToInvite: string[]) => {
    if (isBusy) return;

    isNavigating = true;

    try {
      const result = await bulkInviteMembersMutation
        .mutateAsync(emailsToInvite)
        .catch(() => undefined);
      if (!result) return;

      const invitedCount = result.invitations.length;
      const failedCount = result.failures.length;

      analytics.capture("onboarding_invites_sent", { count: invitedCount, failed: failedCount });

      if (invitedCount > 0 && failedCount === 0) {
        toast.success(
          invitedCount === 1
            ? m.settings_workspace_invite_sent_one()
            : m.settings_workspace_invite_sent_many(),
        );
        emailChips.clear();
        await onDone();
        return;
      }

      toast.error(
        invitedCount > 0
          ? m.settings_workspace_invite_some_failed()
          : m.settings_workspace_invite_none_sent(),
      );
      await onFailure();
    } finally {
      isNavigating = false;
    }
  };
</script>

<InviteEmailInput chips={emailChips} bind:input {isBusy} onSubmit={submitInvites} />
