<script lang="ts">
  import { Button, Popover, Command, Avatar } from "@reintersect/ui";
  import { Debounced } from "runed";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { queries } from "$lib/backendClient";
  import { reactiveQueryArgs, useSession } from "$lib/hooks";
  import { createMutation } from "@tanstack/svelte-query";
  import { useZeroQuery } from "$lib/components/zero";
  import { searchMembersNotInCircle } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    disabled?: boolean;
    slug: string;
  }

  const { disabled = false, slug }: Props = $props();

  const popoverOpen = useQueryState("invite", parseAsBoolean.withDefault(false));
  let search = $state("");

  const searchValue = new Debounced(() => search, 500);
  const session = useSession();
  const searchMembersNotInCircleQuery = useZeroQuery(() =>
    searchMembersNotInCircle(
      { memberId: $session.data?.member?.id },
      { circleSlug: slug, searchValue: searchValue.current }
    )
  );

  const options = $derived(queries.team({ slug }).members.post.mutationOptions());
  const inviteMemberMutation = createMutation(reactiveQueryArgs(() => options));

  const handleItemSelect = (memberId: string) => {
    $inviteMemberMutation.mutate({ memberId });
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
          {#if !searchMembersNotInCircleQuery.isFetching && searchMembersNotInCircleQuery.current}
            {#each searchMembersNotInCircleQuery.current ?? [] as member (member.id)}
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
