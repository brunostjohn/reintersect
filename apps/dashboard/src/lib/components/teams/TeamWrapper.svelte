<script lang="ts">
  import { Separator } from "@reintersect/ui";
  import type { Snippet } from "svelte";
  import type { ThisCircleResult } from "@reintersect/backend/zeroSchema";
  import { useSession } from "$lib/hooks";
  import { TeamSidebar } from ".";
  import EditModal from "./EditModal.svelte";
  import InviteTrigger from "./InviteTrigger.svelte";
  import TeamSkeleton from "./TeamSkeleton.svelte";
  import TeamSubscribeToggle from "./TeamSubscribeToggle.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { thisCircle } from "@reintersect/backend/zeroSchema";
  import { queries } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { createQuery } from "@tanstack/svelte-query";

  interface Props {
    teamSlug: string;
    children?: Snippet;
    child?: Snippet<[ThisCircleResult]>;
  }

  const { teamSlug: slug, children, child }: Props = $props();

  const session = useSession();

  const thisCircleQuery = useZeroQuery(() =>
    thisCircle(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.session?.activeOrganizationId,
        userId: $session.data?.member?.userId,
      },
      slug
    )
  );

  const teamBannerQueryOptions = $derived(queries.team({ slug }).banner.get.queryOptions());
  const teamBannerQuery = createQuery(reactiveQueryArgs(() => teamBannerQueryOptions));
</script>

{#if thisCircleQuery.current && !thisCircleQuery.isFetching}
  {@const { emoji, name, members } = thisCircleQuery.current}
  <div class="bg-background desktop:pt-4 relative m-4 mx-auto w-full max-w-screen-xl px-8 pb-4">
    <div
      class="after:to-background relative aspect-[44_/_9] h-fit w-full overflow-hidden rounded-lg after:absolute after:left-0 after:top-0 after:h-full after:w-full after:bg-gradient-to-b after:from-transparent after:from-50% after:content-['']"
    >
      <img
        src={$teamBannerQuery.data?.url ?? `https://avatar.vercel.sh/${slug}`}
        alt="{slug}'s banner"
        class="h-full w-full"
        loading="lazy"
      />
    </div>

    <div class="relative -top-12 mx-6">
      <p class="mb-2 text-7xl">{emoji}</p>
      <div class="flex items-center gap-2">
        <p class="mr-auto text-4xl font-bold">{name}</p>
        {#if members.find((member) => member.member?.id === $session.data?.member?.id)?.role !== "Member"}
          <InviteTrigger />
          <EditModal {name} {slug} imageUrl={$teamBannerQuery.data?.url ?? undefined} />
        {/if}
        <TeamSubscribeToggle teamSlug={slug} />
      </div>
    </div>
    <div class="relative -top-12 mt-6 flex w-full gap-4">
      <div class="w-[70%]">
        {@render children?.()}
        {@render child?.(thisCircleQuery.current)}
      </div>
      <Separator orientation="vertical" class="" />
      <TeamSidebar {members} />
    </div>
  </div>
{:else if thisCircleQuery.isFetching}
  <TeamSkeleton />
{/if}
