<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton, Table } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import InviteActions from "$lib/components/ui/settings/parts/organisation/InviteActions.svelte";
  import InvitePopover from "$lib/components/ui/settings/parts/organisation/membersTable/invitePopover.svelte";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  type Invitation = QueryResultType<typeof queries.orgs.pendingInvitations>[number];

  const SECOND_MS = 1000;
  const HOUR_MS = 60 * 60 * SECOND_MS;
  const DAY_MS = 24 * HOUR_MS;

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

  const invitationRole = (invitation: Invitation) => {
    const role = invitation.role ?? "member";
    return role.charAt(0).toUpperCase() + role.slice(1);
  };

  const invitationRows = $derived(invitationsQuery.current ?? []);
  const isLoadingFresh = $derived(
    !(invitationsQuery.complete || invitationsQuery.error) && invitationRows.length === 0,
  );
  const isLoadingMore = $derived(invitationsQuery.incompleteWithData);
  const showEmptyState = $derived(invitationsQuery.complete && invitationRows.length === 0);
</script>

<SettingPartContainer
  title={m.common_labels_invites()}
  description={m.settings_workspace_invites_description()}
  wide
>
  {#snippet actions()}
    <InvitePopover />
  {/snippet}

  <div class="@container/invites">
    {#if invitationsQuery.error}
      <p role="alert" class="mb-4 text-sm text-muted-foreground">
        {m.common_feedback_settings_load_failed()}
        {m.common_feedback_check_connection_then_try_again()}
      </p>
    {/if}
    {#if isLoadingMore}
      <div role="status" class="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle class="size-4 animate-spin" />
        {m.settings_workspace_invites_loading_more()}
      </div>
    {/if}
    <div class="overflow-hidden rounded-md border">
      <Table.Root class="table-fixed">
        <Table.Header>
          <Table.Row>
            <Table.Head>{m.common_forms_email()}</Table.Head>
            <Table.Head class="hidden w-28 @xl/invites:table-cell"
              >{m.common_labels_role()}</Table.Head
            >
            <Table.Head class="hidden w-36 @xl/invites:table-cell">
              {m.settings_workspace_invites_column_expires()}
            </Table.Head>
            <Table.Head class="w-16"
              ><span class="sr-only">{m.common_a11y_more_options()}</span></Table.Head
            >
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#if isLoadingFresh}
            {#each [0, 1, 2] as row (row)}
              <Table.Row>
                <Table.Cell class="space-y-2 py-4">
                  <Skeleton class="h-4 w-48 max-w-full" />
                  <Skeleton class="h-3 w-32 @xl/invites:hidden" />
                </Table.Cell>
                <Table.Cell class="hidden @xl/invites:table-cell"
                  ><Skeleton class="h-4 w-16" /></Table.Cell
                >
                <Table.Cell class="hidden @xl/invites:table-cell"
                  ><Skeleton class="h-4 w-28" /></Table.Cell
                >
                <Table.Cell><Skeleton class="size-9" /></Table.Cell>
              </Table.Row>
            {/each}
          {:else}
            {#each invitationRows as invitation (invitation.id)}
              <Table.Row>
                <Table.Cell class="py-4">
                  <span class="block break-all font-medium">{invitation.email}</span>
                  <div
                    class="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground @xl/invites:hidden"
                  >
                    <span>{invitationRole(invitation)}</span>
                    <span>{inviteExpiry(invitation)}</span>
                  </div>
                </Table.Cell>
                <Table.Cell class="hidden @xl/invites:table-cell"
                  >{invitationRole(invitation)}</Table.Cell
                >
                <Table.Cell class="hidden text-muted-foreground @xl/invites:table-cell"
                  >{inviteExpiry(invitation)}</Table.Cell
                >
                <Table.Cell
                  ><InviteActions
                    invitationId={invitation.id}
                    email={invitation.email}
                  /></Table.Cell
                >
              </Table.Row>
            {:else}
              {#if showEmptyState}
                <Table.Row>
                  <Table.Cell colspan={4} class="h-32 text-center text-muted-foreground">
                    {m.settings_workspace_invites_empty()}
                  </Table.Cell>
                </Table.Row>
              {/if}
            {/each}
          {/if}
        </Table.Body>
      </Table.Root>
    </div>
  </div>
</SettingPartContainer>
