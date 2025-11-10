<script lang="ts">
  import { Separator } from "@reintersect/ui";
  import type { Snippet } from "svelte";
  import type { ThisCircleResult } from "@reintersect/backend/zeroSchema";
  import { TeamSidebar } from ".";
  import EditModal from "./EditModal.svelte";
  import InviteTrigger from "./InviteTrigger.svelte";
  import TeamSkeleton from "./TeamSkeleton.svelte";
  import TeamSubscribeToggle from "./TeamSubscribeToggle.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { thisCircle } from "@reintersect/backend/zeroSchema";
  import { getRedirectUrl } from "$lib/utils";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";

  interface Props {
    teamSlug: string;
    children?: Snippet;
    child?: Snippet<[ThisCircleResult]>;
  }

  const { teamSlug: slug, children, child }: Props = $props();

  const auth = useAuthContext();

  const thisCircleQuery = useZeroQuery((auth) =>
    thisCircle(auth, { memberId: auth.memberId, orgId: auth.orgId, circleSlug: slug })
  );

  const bannerUrl = $derived(
    thisCircleQuery.current?.image
      ? getRedirectUrl("banner", thisCircleQuery.current?.image)
      : `https://avatar.vercel.sh/${slug}`
  );
</script>

{#if thisCircleQuery.current && !thisCircleQuery.isFetching}
  {@const { emoji, name, teamMembers } = thisCircleQuery.current}
  <div
    class="bg-background desktop:pt-4 relative m-4 mx-auto w-full max-w-screen-xl px-8 pb-4"
    id="team-wrapper"
  >
    <div
      class="after:to-background relative aspect-[44_/_9] h-fit w-full overflow-hidden rounded-lg after:absolute after:left-0 after:top-0 after:h-full after:w-full after:bg-gradient-to-b after:from-transparent after:from-50% after:content-['']"
    >
      <img src={bannerUrl} alt="{slug}'s banner" class="h-full w-full" loading="eager" />
    </div>

    <div class="relative -top-12 mx-6">
      <p class="mb-2 text-7xl">{emoji}</p>
      <div class="flex items-center gap-2">
        <p class="mr-auto text-4xl font-bold">{name}</p>
        {#if teamMembers.find((member) => member.member?.id === auth.memberId)?.role !== "Member"}
          <InviteTrigger />
          <EditModal {name} {slug} imageUrl={bannerUrl} />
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
      <TeamSidebar members={teamMembers} />
    </div>
  </div>
{:else if thisCircleQuery.isFetching}
  <TeamSkeleton />
{/if}
