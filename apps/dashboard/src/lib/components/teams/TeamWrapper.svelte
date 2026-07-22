<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { Snippet } from "svelte";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Sticker from "@lucide/svelte/icons/sticker";
  import { Button, Separator, Tooltip } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import CircleActionsTrigger from "$lib/components/teams/CircleActionsTrigger.svelte";
  import InviteTrigger from "$lib/components/teams/InviteTrigger.svelte";
  import TeamSidebar from "$lib/components/teams/TeamSidebar.svelte";
  import TeamSkeleton from "$lib/components/teams/TeamSkeleton.svelte";
  import TeamSubscribeToggle from "$lib/components/teams/TeamSubscribeToggle.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCirclePermissions } from "$lib/hooks";
  import { getRedirectUrl, testIdProps } from "$lib/utils";

  interface Props {
    teamSlug: string;
    children?: Snippet;
    child?: Snippet<[NonNullable<QueryResultType<typeof queries.circles.thisCircle>>]>;
  }

  const { teamSlug: slug, children, child }: Props = $props();

  const auth = useAuthContext();

  const thisCircleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));

  const circlePermissions = useCirclePermissions(() => ({ slug }));

  const bannerUrl = $derived(
    thisCircleQuery.current?.image
      ? getRedirectUrl("banner", thisCircleQuery.current?.image)
      : `https://avatar.vercel.sh/${slug}`,
  );

  const canEdit = $derived(circlePermissions.hasRole(["owner", "admin"]));

  const openCircleSettings = () => {
    void goto(`/settings/circle/${slug}`, {
      state: { settingsReturnMeToUrl: page.url.pathname },
    });
  };
</script>

{#if thisCircleQuery.current}
  {@const { emoji, name, teamMembers, visibility } = thisCircleQuery.current}
  <div
    class="relative mx-auto w-full max-w-screen-xl bg-background p-4 pb-4 sm:p-6 lg:p-8 lg:pb-4 desktop:pt-4"
    id="team-wrapper"
  >
    <div
      class="relative aspect-[3_/_1] h-fit w-full overflow-hidden rounded-lg after:absolute after:left-0 after:top-0 after:h-full after:w-full after:bg-gradient-to-b after:from-transparent after:from-50% after:to-background after:content-[''] sm:aspect-[44_/_9]"
    >
      <img src={bannerUrl} alt="{slug}'s banner" class="h-full w-full object-cover" loading="eager">
    </div>

    <div class="relative -top-8 mx-2 sm:-top-12 sm:mx-6">
      <p class="mb-2 text-5xl sm:text-6xl xl:text-7xl">{emoji}</p>
      <div class="flex items-center gap-2">
        <p class="mr-auto min-w-0 truncate text-2xl font-bold sm:text-3xl xl:text-4xl">{name}</p>
        {#if canEdit}
          {#if visibility === "private"}
            <div class="hidden md:block">
              <InviteTrigger {slug} />
            </div>
          {/if}
          <div class="hidden md:block">
            <Tooltip.Root delayDuration={700}>
              <Tooltip.Trigger>
                {#snippet child({ props: tooltipProps })}
                  <Button
                    {...tooltipProps}
                    {...testIdProps("circleEditSettingsTrigger")}
                    variant="outline"
                    onclick={openCircleSettings}
                    aria-label={`${name} Settings`}
                  >
                    <Pencil />
                  </Button>
                {/snippet}
              </Tooltip.Trigger>
              <Tooltip.Content><p>{name} Settings</p></Tooltip.Content>
            </Tooltip.Root>
          </div>
        {/if}

        <CircleActionsTrigger {slug} />
      </div>
    </div>
    <div class="relative -top-8 mt-4 flex w-full gap-4 sm:-top-12 sm:mt-6">
      <div class="min-w-0 flex-1 xl:w-[70%] xl:flex-none">
        {@render children?.()}
        {@render child?.(thisCircleQuery.current)}
      </div>
      <Separator orientation="vertical" class="hidden xl:block" />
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
