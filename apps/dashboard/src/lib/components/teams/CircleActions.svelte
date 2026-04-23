<script lang="ts">
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import LogOut from "@lucide/svelte/icons/log-out";
  import Settings from "@lucide/svelte/icons/settings";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { Dropdown, Tooltip } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { openAddMembersDialog } from "$lib/components/teams/addMembersDialogState.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    slug: string;
    onLeaveRequest?: () => void;
  }

  const { slug, onLeaveRequest }: Props = $props();

  const auth = useAuthContext();
  const thisCircleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));
  const meMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug: slug }));

  const role = $derived(meMemberQuery.current?.role);
  const canEdit = $derived(role === "owner" || role === "admin");
  const isPublic = $derived(thisCircleQuery.current?.visibility === "public");
  const subscribed = $derived(meMemberQuery.current?.subscribed);

  const z = useZero();

  const handleSubscribeToggle = async (event: Event) => {
    event.preventDefault();
    event.stopPropagation();

    const { client, server } = subscribed
      ? z.mutate(mutators.teamMember.unsubscribe({ teamSlug: slug, memberId: auth.memberId }))
      : z.mutate(mutators.teamMember.subscribe({ teamSlug: slug, memberId: auth.memberId }));

    try {
      await client;
    } catch (e) {
      standardErrorHandler("Failed to update subscription", e);
    }

    server.catch(standardErrorHandlerFactory("Failed to update subscription"));
  };
</script>

{#if canEdit && !isPublic}
  <Dropdown.Item onSelect={() => openAddMembersDialog(slug)}>
    <UserPlus class="mr-2 size-4" />
    <span>Add Members</span>
  </Dropdown.Item>
{/if}

<Dropdown.Item onSelect={handleSubscribeToggle}>
  {#if subscribed}
    <BellOff class="mr-2 size-4" />
    <span>Unsubscribe</span>
  {:else}
    <Bell class="mr-2 size-4" />
    <span>Subscribe</span>
  {/if}
</Dropdown.Item>

{#if canEdit}
  <Tooltip.Root>
    <Tooltip.Trigger>
      {#snippet child({ props: tooltipProps })}
        <div {...tooltipProps}>
          <Dropdown.Item onSelect={() => goto(resolve(`/circles/${slug}?edit=true`))}>
            <Settings class="mr-2 size-4" />
            <span>Settings</span>
          </Dropdown.Item>
        </div>
      {/snippet}
    </Tooltip.Trigger>
  </Tooltip.Root>
{/if}

{#if !isPublic}
  <Dropdown.Item class="text-destructive-foreground" onSelect={() => onLeaveRequest?.()}>
    <LogOut class="mr-2 size-4" />
    <span>Leave Circle</span>
  </Dropdown.Item>
{/if}
