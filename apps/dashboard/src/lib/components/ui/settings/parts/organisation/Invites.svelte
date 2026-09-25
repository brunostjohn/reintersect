<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Progress, Skeleton, Table } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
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
    if (timeLeft <= 0) return m.common_status_expired();

    if (timeLeft < DAY_MS) {
      const hours = Math.ceil(timeLeft / HOUR_MS);
      return m.settings_workspace_invites_expires_hours({ count: hours });
    }

    const days = Math.ceil(timeLeft / DAY_MS);
    if (days <= 0) return m.common_status_expired();
    return m.settings_workspace_invites_expires_days({ count: days });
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
    if (remainingPercent <= LOW_REMAINING_PERCENT) return "h-1.5 bg-muted [&>div]:bg-destructive";
    if (remainingPercent <= MID_REMAINING_PERCENT) return "h-1.5 bg-muted [&>div]:bg-amber-500";
    return "h-1.5 bg-muted [&>div]:bg-emerald-500";
  };

  const invitationRole = (invitation: Invitation) => {
    const role = invitation.role ?? "member";
    return role.charAt(0).toUpperCase() + role.slice(1);
  };

  const invitationRows = $derived(
    (invitationsQuery.current ?? []).map((invitation) => ({
      invitation,
      remainingPercent: inviteRemainingPercent(invitation),
    })),
  );
  const isLoadingFresh = $derived(
    !(invitationsQuery.complete || invitationsQuery.error) && invitationRows.length === 0,
  );
  const isLoadingMore = $derived(invitationsQuery.incompleteWithData);
  const showEmptyState = $derived(invitationsQuery.complete && invitationRows.length === 0);
</script>

<SettingPartContainer
  title={m.common_labels_invites()}
  description={m.settings_workspace_invites_description()}
>
  <div class="rounded-md border">
    <Table.Root>
      <Table.Header>
        <Table.Row>
          <Table.Head>{m.common_forms_email()}</Table.Head>
          <Table.Head>{m.common_labels_role()}</Table.Head>
          <Table.Head class="text-right">
            {m.settings_workspace_invites_column_expires()}
          </Table.Head>
          <Table.Head>
            <div class="flex items-center justify-end gap-2">
              {#if isLoadingMore}
                <LoaderCircle class="size-4 animate-spin text-muted-foreground" />
                <span class="sr-only">{m.settings_workspace_invites_loading_more()}</span>
              {/if}
              <InvitePopover buttonClass="h-8" />
            </div>
          </Table.Head>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {#if isLoadingFresh}
          {#each [0, 1, 2] as row (row)}
            <Table.Row>
              <Table.Cell><Skeleton class="h-4 w-48 max-w-full" /></Table.Cell>
              <Table.Cell><Skeleton class="h-4 w-16" /></Table.Cell>
              <Table.Cell>
                <div class="ml-auto flex max-w-28 flex-col items-end gap-1">
                  <Skeleton class="h-4 w-16" />
                  <Skeleton class="h-1.5 w-28" />
                </div>
              </Table.Cell>
              <Table.Cell>
                <div class="flex justify-end"><Skeleton class="h-8 w-20" /></div>
              </Table.Cell>
            </Table.Row>
          {/each}
        {:else}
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
            {#if showEmptyState}
              <Table.Row>
                <Table.Cell colspan={4} class="h-24 text-center">
                  {m.settings_workspace_invites_empty()}
                </Table.Cell>
              </Table.Row>
            {/if}
          {/each}
        {/if}
      </Table.Body>
    </Table.Root>
  </div>
</SettingPartContainer>
