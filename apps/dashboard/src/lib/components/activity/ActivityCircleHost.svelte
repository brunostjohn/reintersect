<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import UsersRound from "@lucide/svelte/icons/users-round";
  import { m } from "@reintersect/copy/messages";
  import { circlePath } from "@reintersect/effect/schema";
  import { Button, Timestamp } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircleMemberCount } from "$lib/hooks/useCircle.svelte";
  import ActivityCtaFact from "./ActivityCtaFact.svelte";
  import ActivityCtaHost from "./ActivityCtaHost.svelte";
  import ActivityFace from "./ActivityFace.svelte";

  interface Props {
    entry: ActivityEntry;
    slots: HeaderSlots;
  }

  const { entry, slots }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.byId({ circleId: entry.subjectId }));
  const circle = $derived(circleQuery.current);
  const adder = $derived(entry.actor);
  const slug = $derived(circle?.slug ?? entry.circle?.slug ?? "");
  const memberCount = useCircleMemberCount(() => slug);
  const members = $derived(memberCount.current);
  const name = $derived(circle?.name ?? entry.circle?.name ?? entry.title ?? "");
  const emoji = $derived(circle?.emoji ?? entry.circle?.emoji ?? "");
  const status = $derived.by(() => {
    if (circle) return "ready";
    if (circleQuery.error !== undefined) return "failed";

    return circleQuery.complete ? "missing" : "loading";
  });
</script>

<ActivityCtaHost
  kind="circle"
  title={`${emoji} ${name}`.trim()}
  {slots}
  {status}
  missing={m.activity_circle_missing()}
  context={entry.reason === "addedToCircle" ? m.activity_circle_added_context() : null}
  onretry={circleQuery.refetch}
>
  {#snippet facts()}
    {#if adder}
      <ActivityCtaFact>
        {#snippet lead()}
          <ActivityFace person={adder} class="size-4" />
        {/snippet}
        {m.activity_circle_added_by({ name: adder.firstName })}
        <span aria-hidden="true">·</span>
        <Timestamp size="xs" time={entry.lastEventAt} live={false} class="inline tabular-nums" />
      </ActivityCtaFact>
    {/if}
    {#if members}
      <ActivityCtaFact>
        {#snippet lead()}
          <UsersRound class="size-3.5" aria-hidden="true" />
        {/snippet}
        {members.capped
          ? m.activity_circle_members_capped({ count: members.count })
          : m.activity_circle_members({ count: members.count })}
      </ActivityCtaFact>
    {/if}
  {/snippet}

  {#snippet body()}
    {#if circle?.description}
      <p
        class="line-clamp-3 text-pretty text-[13px] leading-5 text-foreground/85"
        data-cta-description=""
      >
        {circle.description}
      </p>
    {/if}
  {/snippet}

  {#snippet actions()}
    <Button size="sm" class="h-8 px-3 text-[13px]" href={circlePath({ teamSlug: slug })}>
      {m.activity_open_circle()}
    </Button>
  {/snippet}
</ActivityCtaHost>
