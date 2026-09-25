<script lang="ts">
  import type { QueryResultType, TeamRole } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { AlertDialog, buttonVariants, ScrollArea, Select } from "@reintersect/ui";
  import { mutators, type queries } from "@reintersect/zero";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  type CircleMember = QueryResultType<typeof queries.circles.members>[number];

  interface Props {
    slug: string;
    circleName: string;
    existingMembers: CircleMember[];
    loading: boolean;
  }

  const { slug, circleName = "", existingMembers, loading }: Props = $props();

  const z = useZero();

  let pendingRemoveMemberId = $state<string | null>(null);
  let isRemoving = $state(false);

  const handleRoleChange = async (memberId: string, role: string) => {
    const { client, server } = z.mutate(
      mutators.teamMember.updateRole({
        teamSlug: slug,
        memberId,
        role: role as TeamRole,
      }),
    );
    server.catch(standardErrorHandlerFactory(m.common_feedback_update_role_failed()));

    try {
      await client;
    } catch (error) {
      standardErrorHandler(m.common_feedback_update_role_failed(), error);
    }
  };

  const handleRemoveMember = async () => {
    if (!pendingRemoveMemberId || isRemoving) return;
    isRemoving = true;

    try {
      const { client, server } = z.mutate(
        mutators.teamMember.remove({ teamSlug: slug, memberId: pendingRemoveMemberId }),
      );
      server.catch(standardErrorHandlerFactory(m.common_feedback_remove_member_failed()));
      await client;
    } catch (error) {
      standardErrorHandler(m.common_feedback_remove_member_failed(), error);
    } finally {
      pendingRemoveMemberId = null;
    }
  };

  const requestRemoval = (memberId: string) => {
    isRemoving = false;
    pendingRemoveMemberId = memberId;
  };
</script>

<AlertDialog.Root
  open={pendingRemoveMemberId !== null}
  onOpenChange={(open) => {
    if (!open) pendingRemoveMemberId = null;
  }}
>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.common_feedback_are_you_absolutely_sure()}</AlertDialog.Title>
      <AlertDialog.Description class="mb-2">
        {m.circles_members_remove_description()}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={isRemoving} onclick={() => (pendingRemoveMemberId = null)}>
        {m.common_actions_cancel()}
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={isRemoving}
        onclick={handleRemoveMember}
      >
        {#if isRemoving}
          <LoaderCircle class="mr-2 size-4 animate-spin" />
          {m.common_status_please_wait()}
        {:else}
          {m.common_actions_continue()}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

{#if existingMembers.length > 0 || loading}
  <div class="flex flex-col gap-2">
    <p class="text-sm font-medium text-muted-foreground">
      {m.circles_add_members_existing_heading({ circleName })}
    </p>
    {#if existingMembers.length > 0}
      <ScrollArea.Root class="-mr-4 max-h-60" scrollbarYClasses="mr-0">
        <div class="flex flex-col gap-1 pr-4">
          {#each existingMembers as teamMember (teamMember.id)}
            <div class="flex items-center justify-between rounded-md py-1.5">
              <div class="flex items-center gap-2">
                <AvatarWrapper
                  sizes="32px"
                  memberId={teamMember.member?.id ?? ""}
                  user={teamMember.member?.user ?? null}
                  class="size-8"
                />
                <span class="text-sm">
                  {userDisplayName(teamMember.member?.user)}
                </span>
              </div>
              <div class="flex items-center gap-1.5">
                <Select.Root
                  type="single"
                  value={teamMember.role}
                  disabled={teamMember.role === "owner"}
                  onValueChange={(role) => handleRoleChange(teamMember.memberId, role)}
                >
                  <Select.Trigger class="h-7 w-24 text-xs disabled:opacity-50">
                    {teamMember.role.charAt(0).toUpperCase() + teamMember.role.slice(1)}
                  </Select.Trigger>
                  <Select.Content>
                    <Select.Item value="admin">{m.common_labels_admin()}</Select.Item>
                    <Select.Item value="member">{m.common_labels_member()}</Select.Item>
                  </Select.Content>
                </Select.Root>
                <button
                  type="button"
                  aria-label={m.common_actions_remove_member()}
                  disabled={teamMember.role === "owner"}
                  class="rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                  onclick={() => requestRemoval(teamMember.memberId)}
                >
                  <X class="size-3.5" />
                </button>
              </div>
            </div>
          {/each}
        </div>
      </ScrollArea.Root>
    {:else}
      <div class="flex items-center gap-2 py-2 text-sm text-muted-foreground" role="status">
        <LoaderCircle class="size-4 animate-spin" />
        {m.circles_add_members_loading_existing()}
      </div>
    {/if}
  </div>
{/if}
