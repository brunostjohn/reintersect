<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import UserX from "@lucide/svelte/icons/user-x";
  import { queries } from "@reintersect/backend/zero";
  import { Avatar, Skeleton, SkeletonContext } from "@reintersect/ui";
  import { useZeroQuery } from "$lib/components/zero";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    memberId: string;
  }

  const { memberId }: Props = $props();

  const personQuery = useZeroQuery(() => queries.people.person({ memberId }));
</script>

{#if personQuery.current}
  <Avatar.Root class="size-10">
    <Avatar.Image
      src={wrapApollo(personQuery.current.user?.image)}
      alt={`${personQuery.current.user?.firstName} ${personQuery.current.user?.lastName}`}
    />
    <Avatar.Fallback class="text-sm">
      {personQuery.current.user?.firstName?.charAt(0)}
      {personQuery.current.user?.lastName?.charAt(
        0,
      )}
    </Avatar.Fallback>
  </Avatar.Root>
  <div>
    <p class="mb-1 text-xl font-semibold leading-none">
      {personQuery.current.user?.firstName}
      {personQuery.current.user?.lastName}
    </p>
    {#if personQuery.current.subtitle}
      <p class="text-sm leading-none text-muted-foreground">{personQuery.current.subtitle}</p>
    {/if}
  </div>
{:else if personQuery.loading}
  <SkeletonContext group="people-conversation-skeleton" timeToShowMs={500}>
    <div class="flex items-center gap-2">
      <Skeleton class="size-8 rounded-full" />
      <div class="flex flex-col gap-1">
        <Skeleton class="h-4 w-24" />
        <Skeleton class="h-3 w-12" />
      </div>
    </div>
  </SkeletonContext>
{:else if personQuery.error}
  <div class="flex items-center gap-2">
    <CircleAlert class="size-6 shrink-0 text-red-500" />
    <p class="text-sm leading-none text-muted-foreground">
      There was an error loading this person.
    </p>
  </div>
{:else if personQuery.notFound}
  <div class="flex items-center gap-2">
    <UserX class="size-6 shrink-0 text-muted-foreground" />
    <p class="text-sm leading-none text-muted-foreground">
      This person does not exist or has been deleted.
    </p>
  </div>
{/if}
