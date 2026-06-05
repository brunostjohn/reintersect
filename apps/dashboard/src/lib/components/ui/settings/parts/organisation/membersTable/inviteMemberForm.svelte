<script lang="ts">
  import { toast } from "svelte-sonner";
  import InviteEmailInput from "./InviteEmailInput.svelte";
  import { useBulkInviteMembersMutation } from "./useBulkInviteMembersMutation.svelte";
  import { useInviteEmailChips } from "./useInviteEmailChips.svelte";
  import {
    normalizeInviteEmail,
    useInviteMemberSuggestions,
  } from "./useInviteMemberSuggestions.svelte";

  interface Props {
    onInvited: (() => void) | (() => Promise<void>);
  }

  const { onInvited }: Props = $props();

  let input = $state("");
  let isFinishing = $state(false);

  const inputEmail = $derived(normalizeInviteEmail(input));
  const inviteMemberSuggestions = useInviteMemberSuggestions(() => inputEmail);
  const emailChips = useInviteEmailChips({
    currentUserEmail: () => inviteMemberSuggestions.currentUserEmail,
    memberEmails: () => inviteMemberSuggestions.memberEmails,
    pendingInviteEmails: () => inviteMemberSuggestions.pendingInviteEmails,
  });
  const bulkInviteMembersMutation = useBulkInviteMembersMutation();
  const isBusy = $derived(bulkInviteMembersMutation.isPending || isFinishing);

  const submitInvites = async (emailsToInvite: string[]) => {
    if (isBusy) return;

    isFinishing = true;

    try {
      const result = await bulkInviteMembersMutation
        .mutateAsync(emailsToInvite)
        .catch(() => undefined);
      if (!result) return;

      const invitedCount = result.invitations.length;
      const failedCount = result.failures.length;

      if (invitedCount > 0 && failedCount === 0) {
        toast.success(invitedCount === 1 ? "Invite sent" : "Invites sent");
        emailChips.clear();
        await onInvited();
        return;
      }

      toast.error(invitedCount > 0 ? "Some invites could not be sent" : "No invites sent");
      emailChips.setFailedEmails(result.failures.map(({ email }) => email).filter(Boolean));
    } finally {
      isFinishing = false;
    }
  };
</script>

<InviteEmailInput
  chips={emailChips}
  bind:input
  {isBusy}
  suggestions={inviteMemberSuggestions.suggestions}
  onSubmit={submitInvites}
/>
