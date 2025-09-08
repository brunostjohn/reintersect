<script lang="ts">
  import { Button, Popover, Command, Avatar } from "@reintersect/ui";
  import { Debounced } from "runed";
  import { parseAsBoolean, useQueryState } from "nuqs-svelte";
  import { toast } from "svelte-sonner";
  import { queries, type InferOutput } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { dev } from "$app/environment";
  import {
    createInfiniteQuery,
    createMutation,
    useQueryClient,
    type InfiniteData,
  } from "@tanstack/svelte-query";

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

  const searchOptions = $derived(
    queries.search.people.get.infiniteQueryOptions({
      query: {
        search: searchValue.current,
        limit: 10,
        excludeInactive: false,
        excludeMembersOfCircle: slug,
      },
    })
  );
  const searchMembers = createInfiniteQuery(
    reactiveQueryArgs(() => ({
      ...searchOptions,
      getNextPageParam: (lastPage) => lastPage?.cursor,
    }))
  );

  const pages = $derived(
    $searchMembers?.data?.pages
      ?.map((page) => page.members)
      .flat()
      .filter((member) => !member.__exclude)
  );

  const queryClient = useQueryClient();
  const options = $derived(queries.team({ slug }).members.post.mutationOptions());
  const inviteMemberMutation = createMutation(reactiveQueryArgs(() => options));

  const handleItemSelect = (memberId: string) => {
    $inviteMemberMutation.mutate(
      { memberId },
      {
        onSuccess: async () => {
          await queryClient.invalidateQueries({
            queryKey: queries.team({ slug }).members.get.queryOptions({
              query: { page, limit },
            }).queryKey,
          });
          await queryClient.refetchQueries({
            queryKey: queries.team({ slug }).members.get.queryOptions({
              query: { page, limit },
            }).queryKey,
          });
          await queryClient.invalidateQueries({
            queryKey: queries.team({ slug }).get.queryOptions().queryKey,
          });
          await queryClient.refetchQueries({
            queryKey: queries.team({ slug }).get.queryOptions().queryKey,
          });

          await queryClient.cancelQueries({
            queryKey: queries.search.people.get.infiniteQueryOptions({
              query: {
                search: searchValue.current,
                limit: 10,
                excludeInactive: false,
                excludeMembersOfCircle: slug,
              },
            }).queryKey,
          });

          await queryClient.cancelQueries({
            queryKey: queries.search.people.get.infiniteQueryOptions({
              query: {
                search: searchValue.current,
              },
            }).queryKey,
          });

          queryClient.setQueryData<InfiniteData<InferOutput["search"]["people"]["get"]>>(
            queries.search.people.get.infiniteQueryOptions({
              query: {
                search: searchValue.current,
                limit: 10,
                excludeInactive: false,
                excludeMembersOfCircle: slug,
              },
            }).queryKey,
            (data) => {
              if (!data) return data;

              data.pages = data.pages.map((page) => ({
                ...page,
                members: page.members.map((member) =>
                  member.id === memberId ? { ...member, __exclude: true } : member
                ),
              }));

              return data;
            }
          );

          await queryClient.invalidateQueries({
            queryKey: queries.search.people.get.infiniteQueryOptions({
              query: {
                search: searchValue.current,
                limit: 10,
                excludeInactive: false,
                excludeMembersOfCircle: slug,
              },
            }).queryKey,
          });
        },
        onError: (e) => {
          toast.error("Failed to invite member", {
            description: dev ? e.message : undefined,
          });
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
        <p class="text-muted-foreground text-sm">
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
                <span class="text-muted-foreground text-xs">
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
