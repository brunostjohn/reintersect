<script lang="ts">
  import { Button, Popover, Command, Avatar } from "@reintersect/ui";
  import { Debounced } from "runed";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { toast } from "svelte-sonner";
  import { eden } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";

  interface Props {
    disabled?: boolean;
    slug: string;
    limit: number;
    page: number;
  }

  const { disabled = false, slug, limit, page }: Props = $props();

  const popoverOpen = useQueryState("invite", parseAsBoolean.withDefault(false));
  let search = $state("");

  const searchValue = new Debounced(() => search, 500);

  const searchMembers = eden.search.people.get.createInfiniteQuery(
    reactiveQueryArgs(() => ({
      search: searchValue.current,
      limit: 10,
      excludeInactive: true,
      excludeMembersOfCircle: slug,
    })),
    {
      getNextPageParam: (lastPage) => lastPage?.cursor,
    }
  );

  const pages = $derived($searchMembers?.data?.pages?.map((page) => page.members).flat());

  const utils = eden.getUtils();

  const inviteMemberMutation = eden
    .team(reactiveQueryArgs(() => ({ slug })))
    .members.post.createMutation({
      onSuccess: async () => {
        await Promise.all([
          async () => {
            await utils.team({ slug }).members.get.invalidate({ limit, page });
            await utils.team({ slug }).members.get.refetch({ limit, page });
          },
          async () => {
            await utils.team({ slug }).get.invalidate();
            await utils.team({ slug }).get.refetch();
          },
        ]);

        search = "";
        popoverOpen.current = false;
      },
      onError: () => {
        toast.error("Failed to invite member");
      },
    });

  const handleItemSelect = (memberId: string) => {
    $inviteMemberMutation.mutate(
      { memberId },
      {
        success: true,
        onSuccess: async () => {
          await Promise.all([
            async () => {
              await utils.team({ slug }).members.get.invalidate({ limit, page });
              await utils.team({ slug }).members.get.refetch({ limit, page });
            },
            async () => {
              await utils.team({ slug }).get.invalidate();
              await utils.team({ slug }).get.refetch();
            },
          ]);

          search = "";
          popoverOpen.current = false;
        },
        onError: () => {
          toast.error("Failed to invite member");
        },
      }
    );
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
        <p class="text-sm text-muted-foreground">
          Add a member to your Circle. They will be able to access it immediately.
        </p>
      </div>
      <Command.Root class="rounded-sm border shadow-md md:min-w-[450px]" shouldFilter={false}>
        <Command.Input placeholder="Search for a teammate..." bind:value={search} />

        <Command.List>
          <Command.Empty>No results found.</Command.Empty>
          {#each pages ?? [] as member (member.id)}
            <Command.Item value={member.id} onSelect={() => handleItemSelect(member.id)}>
              <Avatar.Root>
                <Avatar.Image src={member.user.imageUrl} />
                <Avatar.Fallback>
                  {member.user.firstName?.charAt(0)}{member.user.lastName?.charAt(0)}
                </Avatar.Fallback>
              </Avatar.Root>
              <div class="flex flex-col">
                <span>
                  {member.user.firstName}
                  {member.user.lastName}
                </span>
                <span class="text-xs text-muted-foreground">
                  {member.user.email}
                </span>
              </div>
            </Command.Item>
          {/each}
        </Command.List>
      </Command.Root>
    </div>
  </Popover.Content>
</Popover.Root>
