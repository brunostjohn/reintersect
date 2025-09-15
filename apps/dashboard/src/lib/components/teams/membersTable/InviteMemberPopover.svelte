<script lang="ts">
  import { Button, Popover, Command, Avatar } from "@reintersect/ui";
  import { Debounced } from "runed";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { useSession } from "$lib/hooks";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { circleMembers, orgMembers } from "@reintersect/backend/zeroSchema";
  import { standardErrorHandler, standardErrorHandlerFactory, wrapApollo } from "$lib/utils";
  import { createId } from "@paralleldrive/cuid2";

  interface Props {
    disabled?: boolean;
    slug: string;
  }

  const { disabled = false, slug }: Props = $props();

  const popoverOpen = useQueryState("invite", parseAsBoolean.withDefault(false));
  let search = $state("");

  const searchValue = new Debounced(() => search, 500);
  const session = useSession();
  const orgMembersQuery = useZeroQuery(() =>
    orgMembers(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.member?.organizationId,
      },
      { search: searchValue.current }
    )
  );

  const membersInCircleQuery = useZeroQuery(() =>
    circleMembers(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.member?.organizationId,
      },
      { circleSlug: slug }
    )
  );
  const isFetchingMembersNotInCircle = $derived(
    !orgMembersQuery.isFetching && !membersInCircleQuery.isFetching
  );

  const membersNotInCircle = $derived(
    orgMembersQuery.current?.filter(
      (user) =>
        user.user &&
        !membersInCircleQuery.current?.some((member) => member.member?.userId === user.userId)
    )
  );

  const z = useZero();

  const handleItemSelect = async (memberId: string) => {
    const { client, server } = z.current.mutate.teamMember.add({
      teamSlug: slug,
      memberId,
      id: createId(),
    });

    try {
      await client;
    } catch (error) {
      standardErrorHandler("Failed to add member", error);
    }

    server.catch(standardErrorHandlerFactory("Failed to add member"));
  };
</script>

<Popover.Root bind:open={popoverOpen.current}>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button {...props} class="ml-auto" variant="secondary" {disabled}>Add member</Button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content class="w-92 bg-transparent backdrop-blur-lg backdrop-saturate-150">
    <div class="grid gap-4 p-1">
      <div class="space-y-2">
        <h4 class="font-medium leading-none">Add member</h4>
        <p class="text-muted-foreground text-sm">
          Add a member to your Circle. They will be able to access it immediately.
        </p>
      </div>
      <Command.Root class="rounded-sm border shadow-md md:min-w-[450px]" shouldFilter={false}>
        <Command.Input placeholder="Search for a teammate..." bind:value={search} />

        <Command.List>
          <Command.Empty>No results found.</Command.Empty>
          {#if isFetchingMembersNotInCircle && membersNotInCircle}
            {#each membersNotInCircle ?? [] as member (member.id)}
              <Command.Item value={member.id} onSelect={() => handleItemSelect(member.id)}>
                <Avatar.Root>
                  <Avatar.Image src={wrapApollo(member?.user?.image)} />
                  <Avatar.Fallback>
                    {member.user?.firstName?.charAt(0)}{member?.user?.lastName?.charAt(0)}
                  </Avatar.Fallback>
                </Avatar.Root>
                <div class="flex flex-col">
                  <span>
                    {member.user?.firstName}
                    {member.user?.lastName}
                  </span>
                  <span class="text-muted-foreground text-xs">
                    {member.user?.email}
                  </span>
                </div>
              </Command.Item>
            {/each}
          {/if}
        </Command.List>
      </Command.Root>
    </div>
  </Popover.Content>
</Popover.Root>
