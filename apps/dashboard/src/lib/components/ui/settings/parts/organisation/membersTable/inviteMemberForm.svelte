<script lang="ts">
  import type { TeamVisibility } from "@reintersect/database/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { mutators } from "@reintersect/zero";
  import { toast } from "svelte-sonner";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandlerFactory } from "$lib/utils";
  import InviteEmailInput from "./InviteEmailInput.svelte";
  import { useBulkInviteMembersMutation } from "./useBulkInviteMembersMutation.svelte";
  import { useInviteEmailChips } from "./useInviteEmailChips.svelte";
  import {
    normalizeInviteEmail,
    useInviteMemberSuggestions,
  } from "./useInviteMemberSuggestions.svelte";

  interface TargetCircle {
    id: string;
    slug: string;
    visibility: TeamVisibility;
    name: string;
    emoji: string;
  }

  interface Props {
    circleId?: string;
    landingPath?: string;
    targetCircle?: TargetCircle;
    onInvited: (() => void) | (() => Promise<void>);
  }

  const { circleId, landingPath, targetCircle, onInvited }: Props = $props();

  const z = useZero();

  let input = $state("");
  let isFinishing = $state(false);

  const inputEmail = $derived(normalizeInviteEmail(input));
  const inviteMemberSuggestions = useInviteMemberSuggestions(() => inputEmail);
  const emailChips = useInviteEmailChips({
    currentUserEmail: () => inviteMemberSuggestions.currentUserEmail,
    memberEmails: () => inviteMemberSuggestions.memberEmails,
    pendingInviteEmails: () => inviteMemberSuggestions.pendingInviteEmails,
    circleMemberId: (email) =>
      targetCircle && targetCircle.visibility !== "public"
        ? inviteMemberSuggestions.memberIdByEmail.get(email)
        : undefined,
  });
  const bulkInviteMembersMutation = useBulkInviteMembersMutation(
    () => landingPath,
    () => circleId,
  );
  const isBusy = $derived(bulkInviteMembersMutation.isPending || isFinishing);

  const addMembersToCircle = async (circle: TargetCircle, memberIds: readonly string[]) => {
    const reportFailure = standardErrorHandlerFactory(
      m.settings_workspace_invite_add_to_circle_failed(),
    );
    const createdAt = Date.now();

    const clientResults = await Promise.all(
      memberIds.map((memberId) => {
        const { client, server } = z.mutate(
          mutators.teamMember.add({ teamSlug: circle.slug, memberId, id: createId(), createdAt }),
        );

        server.then((result) => {
          if (result.type === "error") reportFailure(result.error);
        }, reportFailure);

        return client.then(
          (result) => result,
          (error) => ({ type: "error", error }) as const,
        );
      }),
    );

    const failures = clientResults.flatMap((result) =>
      result.type === "error" ? [result.error] : [],
    );
    for (const failure of failures) reportFailure(failure);

    return failures.length === 0;
  };

  const sendInvites = async (emailsToInvite: string[], withAdditions: boolean) => {
    const result = await bulkInviteMembersMutation
      .mutateAsync(emailsToInvite)
      .catch(() => undefined);
    if (!result) return false;

    const invitedCount = result.invitations.length;
    const failedCount = result.failures.length;

    if (invitedCount > 0 && failedCount === 0) {
      toast.success(
        withAdditions || invitedCount > 1
          ? m.settings_workspace_invite_sent_many()
          : m.settings_workspace_invite_sent_one(),
      );
      return true;
    }

    toast.error(
      invitedCount > 0
        ? m.settings_workspace_invite_some_failed()
        : m.settings_workspace_invite_none_sent(),
    );
    emailChips.setFailedEmails(result.failures.map(({ email }) => email).filter(Boolean));
    return false;
  };

  const submitInvites = async (emailsToInvite: string[]) => {
    if (isBusy) return;

    const circle = targetCircle;
    const memberIds = circle ? [...emailChips.circleMemberIds] : [];
    if (memberIds.length === 0 && emailsToInvite.length === 0) return;

    isFinishing = true;

    try {
      const added =
        circle && memberIds.length > 0 ? await addMembersToCircle(circle, memberIds) : true;
      if (!added) return;

      const invited =
        emailsToInvite.length > 0 ? await sendInvites(emailsToInvite, memberIds.length > 0) : true;
      if (!invited) return;

      if (emailsToInvite.length === 0) toast.success(m.settings_workspace_invite_added_to_circle());

      emailChips.clear();
      await onInvited();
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
