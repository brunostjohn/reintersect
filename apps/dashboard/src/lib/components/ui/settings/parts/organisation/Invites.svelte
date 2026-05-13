<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { queries } from "@reintersect/backend/zero";
  import { Progress, Table } from "@reintersect/ui";
  import InviteActions from "$lib/components/ui/settings/parts/organisation/InviteActions.svelte";
  import InvitePopover from "$lib/components/ui/settings/parts/organisation/membersTable/invitePopover.svelte";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  type Invitation = QueryResultType<typeof queries.orgs.pendingInvitations>[number];

  const SECOND_MS = 1000;
  const HOUR_MS = 60 * 60 * SECOND_MS;
  const DAY_MS = 24 * HOUR_MS;
  const PERCENT_MAX = 100;
  const LOW_REMAINING_PERCENT = 25;
  const MID_REMAINING_PERCENT = 50;

  const invitationsQuery = useZeroQuery(() =>
    queries.orgs.pendingInvitations({ search: undefined }),
  );

  const timestampMs = (timestamp: Date | number) =>
    timestamp instanceof Date ? timestamp.getTime() : timestamp;

  const inviteExpiry = (invitation: Invitation) => {
    const timeLeft = timestampMs(invitation.expiresAt) - Date.now();
    if (timeLeft <= 0) return "Expired";

    if (timeLeft < DAY_MS) {
      const hours = Math.ceil(timeLeft / HOUR_MS);
      if (hours === 1) return "1 hour";
      return `${hours} hours`;
    }

    const days = Math.ceil(timeLeft / DAY_MS);
    if (days <= 0) return "Expired";
    if (days === 1) return "1 day";
    return `${days} days`;
  };

  const inviteRemainingPercent = (invitation: Invitation) => {
    const createdAt = timestampMs(invitation.createdAt);
    const expiresAt = timestampMs(invitation.expiresAt);
    const total = expiresAt - createdAt;
    if (total <= 0) return 0;

    const remaining = expiresAt - Date.now();
    return Math.max(0, Math.min(PERCENT_MAX, (remaining / total) * PERCENT_MAX));
  };

  const inviteExpiryProgressClass = (remainingPercent: number) => {
    if (remainingPercent <= LOW_REMAINING_PERCENT) return "h-1.5 bg-zinc-800 [&>div]:bg-red-500";
    if (remainingPercent <= MID_REMAINING_PERCENT) return "h-1.5 bg-zinc-800 [&>div]:bg-amber-500";
    return "h-1.5 bg-zinc-800 [&>div]:bg-emerald-500";
  };

  const invitationRole = (invitation: Invitation) => {
    const role = invitation.role ?? "member";
    return role.charAt(0).toUpperCase() + role.slice(1);
  };

  const invitationRows = $derived(
    invitationsQuery.current?.map((invitation) => ({
      invitation,
      remainingPercent: inviteRemainingPercent(invitation),
    })),
  );
</script>

<SettingPartContainer title="Invites" description="Manage pending workspace invitations.">
  <div class="rounded-md border">
    {#if invitationRows}
      <Table.Root>
        <Table.Header>
          <Table.Row>
            <Table.Head>Email</Table.Head>
            <Table.Head>Role</Table.Head>
            <Table.Head class="text-right">Expires</Table.Head>
            <Table.Head>
              <div class="flex justify-end"><InvitePopover buttonClass="h-8" /></div>
            </Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each invitationRows as { invitation, remainingPercent } (invitation.id)}
            <Table.Row>
              <Table.Cell>{invitation.email}</Table.Cell>
              <Table.Cell>{invitationRole(invitation)}</Table.Cell>
              <Table.Cell>
                <div class="ml-auto flex max-w-28 flex-col items-end gap-1">
                  <span>{inviteExpiry(invitation)}</span>
                  <Progress
                    value={remainingPercent}
                    class={inviteExpiryProgressClass(remainingPercent)}
                  />
                </div>
              </Table.Cell>
              <Table.Cell> <InviteActions invitationId={invitation.id} /> </Table.Cell>
            </Table.Row>
          {:else}
            <Table.Row>
              <Table.Cell colspan={4} class="h-24 text-center">No pending invites.</Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    {:else}
      <div class="flex flex-col items-center gap-1 p-4 text-muted-foreground">
        <LoaderCircle class="animate-spin" />
        <p>Fetching invites...</p>
      </div>
    {/if}
  </div>
</SettingPartContainer>
