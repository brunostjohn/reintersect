<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { Snippet } from "svelte";
  import Sticker from "@lucide/svelte/icons/sticker";
  import { queries } from "@reintersect/backend/zero";
  import { Separator } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import CircleActionsTrigger from "$lib/components/teams/CircleActionsTrigger.svelte";
  import EditModal from "$lib/components/teams/EditModal.svelte";
  import InviteTrigger from "$lib/components/teams/InviteTrigger.svelte";
  import TeamSidebar from "$lib/components/teams/TeamSidebar.svelte";
  import TeamSkeleton from "$lib/components/teams/TeamSkeleton.svelte";
  import TeamSubscribeToggle from "$lib/components/teams/TeamSubscribeToggle.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { getRedirectUrl } from "$lib/utils";

  interface Props {
    teamSlug: string;
    children?: Snippet;
    child?: Snippet<[NonNullable<QueryResultType<typeof queries.circles.thisCircle>>]>;
  }

  const { teamSlug: slug, children, child }: Props = $props();

  const auth = useAuthContext();

  const thisCircleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));

  const meMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug: slug }));

  const bannerUrl = $derived(
    thisCircleQuery.current?.image
      ? getRedirectUrl("banner", thisCircleQuery.current?.image)
      : `https://avatar.vercel.sh/${slug}`,
  );

  const canEdit = $derived(
    meMemberQuery.current?.role === "owner" || meMemberQuery.current?.role === "admin",
  );
</script>

{#if thisCircleQuery.current}
  {@const { emoji, name, teamMembers, visibility } = thisCircleQuery.current}
  <div
    class="relative m-4 mx-auto w-full max-w-screen-xl bg-background px-8 pb-4 desktop:pt-4"
    id="team-wrapper"
  >
    <div
      class="relative aspect-[44_/_9] h-fit w-full overflow-hidden rounded-lg after:absolute after:left-0 after:top-0 after:h-full after:w-full after:bg-gradient-to-b after:from-transparent after:from-50% after:to-background after:content-['']"
    >
      <img src={bannerUrl} alt="{slug}'s banner" class="h-full w-full" loading="eager">
    </div>

    <div class="relative -top-12 mx-6">
      <p class="mb-2 text-7xl">{emoji}</p>
      <div class="flex items-center gap-2">
        <p class="mr-auto text-4xl font-bold">{name}</p>
        {#if canEdit}
          {#if visibility === "private"}
            <InviteTrigger {slug} />
          {/if}
          <EditModal {name} {slug} imageUrl={bannerUrl} />
        {/if}

        <CircleActionsTrigger {slug} />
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
{:else if thisCircleQuery.notFound}
  <div class="flex h-[400px] flex-col items-center justify-center gap-2">
    <Sticker class="size-10 text-muted-foreground" />
    <p class="max-w-sm text-center text-muted-foreground">
      This circle does not exist or has been deleted.
    </p>
  </div>
{:else if thisCircleQuery.incomplete}
  <TeamSkeleton />
{:else if thisCircleQuery.error}
  <div class="flex h-[400px] flex-col items-center justify-center gap-2">
    <Sticker class="size-10 text-muted-foreground" />
    <p class="max-w-sm text-center text-muted-foreground">
      An error occurred while loading this circle.
    </p>
  </div>
{/if}
