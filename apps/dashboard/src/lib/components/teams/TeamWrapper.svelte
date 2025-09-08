<script lang="ts">
  import { Separator, Skeleton } from "@reintersect/ui";
  import type { Snippet } from "svelte";
  import { eden, queries, type InferOutput } from "$lib/backendClient";
  import { reactiveQueryArgs, useSession } from "$lib/hooks";
  import { TeamSidebar } from ".";
  import EditModal from "./EditModal.svelte";
  import InviteTrigger from "./InviteTrigger.svelte";
  import TeamSkeleton from "./TeamSkeleton.svelte";
  import { createQuery } from "@tanstack/svelte-query";
  import TeamSubscribeToggle from "./TeamSubscribeToggle.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { thisCircle } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    teamSlug: string;
    children?: Snippet;
    child?: Snippet<[InferOutput["team"][":slug"]["get"]]>;
  }

  const { teamSlug: slug, children, child }: Props = $props();

  const session = useSession();

  const options = $derived(queries.team({ slug }).get.queryOptions());
  const teamQuery = createQuery(reactiveQueryArgs(() => options));
  const zeroQuery = useZeroQuery(() =>
    thisCircle(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.session?.activeOrganizationId,
        userId: $session.data?.member?.userId,
      },
      slug
    )
  );

  $inspect(zeroQuery.current);
</script>

{#if zeroQuery.current && zeroQuery.details.type === "complete"}
  {@const { emoji, name, members, image } = zeroQuery.current}
  <div class="bg-background desktop:pt-4 relative m-4 mx-auto w-full max-w-screen-xl px-8 pb-4">
    <div
      class="after:to-background relative aspect-[44_/_9] h-fit w-full overflow-hidden rounded-lg after:absolute after:left-0 after:top-0 after:h-full after:w-full after:bg-gradient-to-b after:from-transparent after:from-50% after:content-['']"
    >
      <img
        src={image ?? `https://avatar.vercel.sh/${slug}`}
        alt="{slug}'s banner"
        class="h-full w-full"
      />
    </div>

    <div class="relative -top-12 mx-6">
      <p class="mb-2 text-7xl">{emoji}</p>
      <div class="flex items-center gap-2">
        <p class="mr-auto text-4xl font-bold">{name}</p>
        {#if members.find((member) => member.member?.id === $session.data?.member?.id)?.role !== "Member"}
          <InviteTrigger />
          <EditModal {name} {slug} imageUrl={wrapApollo(image) ?? undefined} />
        {/if}
        <TeamSubscribeToggle teamSlug={slug} />
      </div>
    </div>
    <div class="relative -top-12 mt-6 flex w-full gap-4">
      <div class="w-[70%]">
        {@render children?.()}
        {@render child?.(zeroQuery.current)}
      </div>
      <Separator orientation="vertical" class="" />
      <TeamSidebar {members} />
    </div>
  </div>
{:else}
  <TeamSkeleton />
{/if}
