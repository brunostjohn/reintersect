<script lang="ts">
  import { Separator } from "@reintersect/ui";
  import type { Snippet } from "svelte";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { TeamSidebar } from ".";
  import EditModal from "./EditModal.svelte";
  import InviteTrigger from "./InviteTrigger.svelte";
  import TeamSkeleton from "./TeamSkeleton.svelte";
  import TeamSubscribeToggle from "./TeamSubscribeToggle.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zero";
  import { getRedirectUrl } from "$lib/utils";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { Sticker } from "@reintersect/ui/icons";

  interface Props {
    teamSlug: string;
    children?: Snippet;
    child?: Snippet<[NonNullable<QueryResultType<typeof queries.circles.thisCircle>>]>;
  }

  const { teamSlug: slug, children, child }: Props = $props();

  const auth = useAuthContext();

  const thisCircleQuery = useZeroQuery((ctx) =>
    queries.circles.thisCircle({ memberId: ctx.memberId, orgId: ctx.orgId, circleSlug: slug })
  );

  $inspect(thisCircleQuery.current);

  const bannerUrl = $derived(
    thisCircleQuery.current?.image
      ? getRedirectUrl("banner", thisCircleQuery.current?.image)
      : `https://avatar.vercel.sh/${slug}`
  );
</script>

{#if thisCircleQuery.current}
  {@const { emoji, name, teamMembers } = thisCircleQuery.current}
  <div
    class="relative m-4 mx-auto w-full max-w-screen-xl bg-background px-8 pb-4 desktop:pt-4"
    id="team-wrapper"
  >
    <div
      class="relative aspect-[44_/_9] h-fit w-full overflow-hidden rounded-lg after:absolute after:left-0 after:top-0 after:h-full after:w-full after:bg-gradient-to-b after:from-transparent after:from-50% after:to-background after:content-['']"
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
{:else if thisCircleQuery.details?.type === "complete" && !thisCircleQuery.current}
  <div class="flex h-[400px] flex-col items-center justify-center gap-2">
    <Sticker class="size-10 text-muted-foreground" />
    <p class="max-w-sm text-center text-muted-foreground">
      This circle does not exist or has been deleted.
    </p>
  </div>
{:else}
  <TeamSkeleton />
{/if}
