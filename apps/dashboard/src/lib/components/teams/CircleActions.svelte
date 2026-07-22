<script lang="ts">
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import LogOut from "@lucide/svelte/icons/log-out";
  import Settings from "@lucide/svelte/icons/settings";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { Dropdown, Tooltip } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { openAddMembersDialog } from "$lib/components/teams/addMembersDialogState.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useCirclePermissions } from "$lib/hooks";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    slug: string;
    onLeaveRequest?: () => void;
  }

  const { slug, onLeaveRequest }: Props = $props();

  const thisCircleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));
  const circlePermissions = useCirclePermissions(() => ({ slug }));

  const canEdit = $derived(circlePermissions.hasRole(["owner", "admin"]));
  const isPublic = $derived(thisCircleQuery.current?.visibility === "public");
  const subscribed = $derived(circlePermissions.member?.subscribed);

  const z = useZero();

  const handleSubscribeToggle = async (event: Event) => {
    event.preventDefault();
    event.stopPropagation();

    const { client, server } = subscribed
      ? z.mutate(mutators.teamMember.unsubscribe({ teamSlug: slug }))
      : z.mutate(mutators.teamMember.subscribe({ teamSlug: slug }));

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
          <Dropdown.Item
            onSelect={() =>
              goto(`/settings/circle/${slug}`, {
                state: { settingsReturnMeToUrl: page.url.pathname },
              })}
          >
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
