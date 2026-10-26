<script module lang="ts">
  const EXISTING_MEMBER_ROW_HEIGHT = 48;

  const LIST_TTL = "1m";
</script>

<script lang="ts">
  import type { TeamRole } from "@reintersect/database/zero";
  import type { CircleMemberPageRow } from "@reintersect/zero";
  import type { JoinedAtStartRow } from "$lib/components/ui/settings/parts/circle/members/types";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { AlertDialog, Button, buttonVariants, ScrollArea, Select } from "@reintersect/ui";
  import {
    CIRCLE_MEMBERS_PAGE_SIZE,
    getCircleMembersPageQuery,
    mutators,
    queries,
  } from "@reintersect/zero";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZero, ZeroVirtualList } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    slug: string;
    circleName: string;
  }

  const { slug, circleName = "" }: Props = $props();

  const headingId = $props.id();
  const z = useZero();

  let controller = $state.raw<ZeroVirtualListController<CircleMemberPageRow, JoinedAtStartRow>>();
  let scrollElement = $state<HTMLDivElement | null>(null);
  let pendingRemoveMemberId = $state<string | null>(null);
  let isRemoving = $state(false);
  let openRoleMemberId = $state<string | null>(null);
  let retryEpoch = $state(0);

  const pinnedRowKeys = $derived(openRoleMemberId === null ? [] : [openRoleMemberId]);
  const hasRows = $derived((controller?.loadedRows.length ?? 0) > 0);
  const knownEmpty = $derived(
    controller?.complete === true && controller.error === undefined && !hasRows,
  );

  const trackRoleMenu = (memberId: string, open: boolean) => {
    if (open) openRoleMemberId = memberId;
    else if (openRoleMemberId === memberId) openRoleMemberId = null;
  };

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
      controller?.refresh(memberId);
    } catch (error) {
      standardErrorHandler(m.common_feedback_update_role_failed(), error);
    }
  };

  const handleRemoveMember = async () => {
    const memberId = pendingRemoveMemberId;

    if (!memberId || isRemoving) return;
    isRemoving = true;

    try {
      const { client, server } = z.mutate(mutators.teamMember.remove({ teamSlug: slug, memberId }));
      server.catch(standardErrorHandlerFactory(m.common_feedback_remove_member_failed()));
      await client;
      controller?.remove([memberId]);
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

<div class={["flex flex-col gap-2", knownEmpty && "hidden"]}>
  <p id={headingId} class="text-sm font-medium text-muted-foreground">
    {m.circles_add_members_existing_heading({ circleName })}
  </p>
  <ScrollArea.PrimitiveRoot class="relative -mr-4 max-h-60 overflow-hidden">
    <ScrollArea.Viewport
      bind:ref={scrollElement}
      class="h-full max-h-[inherit] w-full rounded-[inherit]"
    >
      <!-- biome-ignore lint/a11y/useAriaPropsSupportedByRole: the label applies once loaded rows make this a list -->
      <div
        role={hasRows ? "list" : undefined}
        aria-labelledby={hasRows ? headingId : undefined}
        class="w-full"
      >
        <ZeroVirtualList
          bind:controller
          getScrollElement={() => scrollElement}
          listContextParams={{ slug, retryEpoch }}
          getSingleQuery={({ id }) => ({
            query: queries.circles.memberRow({ circleSlug: slug, memberId: id }),
            options: { ttl: LIST_TTL },
          })}
          toStartRow={({ id, joinedAt }) => ({ id, joinedAt: joinedAt ?? 0 })}
          getPageQuery={({ limit, start, dir }) => ({
            query: getCircleMembersPageQuery({ circleSlug: slug, dir, limit, start }),
            options: { ttl: LIST_TTL },
          })}
          getRowKey={({ memberId }) => memberId}
          {pinnedRowKeys}
          pageSize={CIRCLE_MEMBERS_PAGE_SIZE}
          itemSize={EXISTING_MEMBER_ROW_HEIGHT}
        >
          {#snippet children(teamMember)}
            <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the list and its rows -->
            <div role="listitem" class="flex h-12 items-center justify-between gap-2 pr-4">
              <div class="flex min-w-0 items-center gap-2">
                <AvatarWrapper
                  sizes="32px"
                  memberId={teamMember.memberId}
                  user={teamMember.member?.user ?? null}
                  class="size-8 shrink-0"
                  presence
                />
                <span class="min-w-0 truncate text-sm">
                  {userDisplayName(teamMember.member?.user)}
                </span>
              </div>
              <div class="flex shrink-0 items-center gap-1.5">
                <Select.Root
                  type="single"
                  value={teamMember.role}
                  disabled={teamMember.role === "owner"}
                  onOpenChange={(open) => trackRoleMenu(teamMember.memberId, open)}
                  onValueChange={(role) => handleRoleChange(teamMember.memberId, role)}
                >
                  <Select.Trigger
                    aria-label={m.settings_workspace_member_row_role_for({ name: userDisplayName(teamMember.member?.user) })}
                    class="h-7 w-24 text-xs disabled:opacity-50"
                  >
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
          {/snippet}

          {#snippet listSkeleton()}
            <div class="flex items-center gap-2 py-2 text-sm text-muted-foreground" role="status">
              <LoaderCircle class="size-4 animate-spin" />
              {m.circles_add_members_loading_existing()}
            </div>
          {/snippet}

          {#snippet edgeIndicator()}
            <LoaderCircle class="size-4 animate-spin text-muted-foreground" />
          {/snippet}

          {#snippet error()}
            <div
              class="flex items-center justify-between gap-2 py-1.5 pr-4 text-sm text-muted-foreground"
              role="alert"
            >
              <span class="min-w-0">{m.circles_members_load_failed()}</span>
              <Button size="sm" variant="outline" onclick={() => (retryEpoch += 1)}>
                {m.common_actions_try_again()}
              </Button>
            </div>
          {/snippet}
        </ZeroVirtualList>
      </div>
    </ScrollArea.Viewport>
    <ScrollArea.Scrollbar orientation="vertical" class="mr-0" />
  </ScrollArea.PrimitiveRoot>
</div>
