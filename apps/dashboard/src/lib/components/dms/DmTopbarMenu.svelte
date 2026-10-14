<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Button, cn, DropdownContextMenu, IsPhone, mergeProps, Tooltip } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import PersonMenuItems from "$lib/components/ui/sidebar/people/PersonMenuItems.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { usePersonMuteState, usePersonReadState } from "$lib/hooks";

  interface Props {
    partnerId: string;
    class?: string;
  }

  const { partnerId, class: className }: Props = $props();

  const phone = new IsPhone();
  const personQuery = useZeroQuery(() => queries.people.person({ memberId: partnerId }));
  const conversationQuery = useZeroQuery(() =>
    queries.people.conversation({ fromMemberId: partnerId }),
  );
  const readState = usePersonReadState(() => ({
    personId: partnerId,
    conversation: conversationQuery.current,
  }));
  const muteState = usePersonMuteState(() => ({
    personId: partnerId,
    conversation: conversationQuery.current,
  }));

  const partnerUser = $derived(personQuery.current?.user);

  const actionsLabel = () => m.common_a11y_actions_for({ name: userDisplayName(partnerUser) });
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props: dropdownProps })}
        <Tooltip.Root delayDuration={700}>
          <Tooltip.Trigger id={dropdownProps.id}>
            {#snippet child({ props: tooltipProps })}
              <Button
                {...mergeProps(tooltipProps, dropdownProps)}
                variant="ghost"
                aria-label={actionsLabel()}
                class={cn(
                  "size-8 shrink-0 rounded-md p-0 text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0",
                  className,
                )}
                data-dm-topbar-menu=""
              >
                <Ellipsis class="size-4" />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content>{actionsLabel()}</Tooltip.Content>
        </Tooltip.Root>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content
    mobileAccessibleLabel={actionsLabel()}
    dropdownAlign="end"
    dropdownSideOffset={6}
    onCloseAutoFocus={(event) => {
      if (!phone.current) event.preventDefault();
    }}
  >
    <PersonMenuItems personId={partnerId} {readState} {muteState} />
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
