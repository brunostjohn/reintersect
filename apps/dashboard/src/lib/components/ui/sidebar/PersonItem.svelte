<script lang="ts">
  import { Avatar, Sidebar } from "@reintersect/ui";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import {
    useQueryClient,
    type CreateInfiniteQueryOptions,
    type QueryOptions,
  } from "@tanstack/svelte-query";
  import { edenRaw, queries } from "$lib/backendClient";

  interface Props {
    firstName: string;
    lastName: string;
    image?: string;
    id: string;
  }

  const { firstName, lastName, image, id }: Props = $props();

  const initials = $derived(`${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase());

  const queryClient = useQueryClient();
  const ONE_MINUTE = 5 * 60 * 1000;
  let lastPrefetch = null as Date | null;
  let isPrefetching = false;
  const hoverPrefetch = async () => {
    if (
      isPrefetching ||
      (lastPrefetch instanceof Date && lastPrefetch.getTime() + ONE_MINUTE > Date.now())
    )
      return;

    isPrefetching = true;

    const personOptions = queries.people({ id }).get.queryOptions();
    const personInfiniteOptions = {
      queryKey: ["messages", id],
      queryFn: async ({ pageParam }) => {
        const { data, error } = await edenRaw.message({ toMemberId: id }).get({
          query: {
            limit: 10,
            ...((pageParam as string | undefined)
              ? { cursor: pageParam as string | undefined }
              : {}),
          },
        });

        if (error) throw error;

        return data;
      },
    } satisfies Omit<CreateInfiniteQueryOptions, "getNextPageParam" | "initialPageParam">;

    await Promise.all([
      queryClient.prefetchQuery(personOptions),
      queryClient.prefetchInfiniteQuery({
        ...personInfiniteOptions,
        initialPageParam: undefined,
        getNextPageParam: (lastPage) => lastPage?.nextCursor,
      }),
    ]);

    lastPrefetch = new Date();
    isPrefetching = false;
  };
</script>

<Sidebar.MenuItem onmouseenter={hoverPrefetch}>
  <Sidebar.MenuButton
    isActive={page.url.pathname === `/people/${id}`}
    onclick={() => goto(`/people/${id}`)}
  >
    <Avatar.Root class="size-4">
      <Avatar.Image src={image} alt={`${firstName} ${lastName}`} />
      <Avatar.Fallback class="text-[0.4rem]">{initials}</Avatar.Fallback>
    </Avatar.Root>
    <p>{firstName} {lastName}</p>
  </Sidebar.MenuButton>
</Sidebar.MenuItem>
