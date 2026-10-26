<script module lang="ts">
  const RECENT_LIMIT = 5;

  const DECIDED_LIMIT = 3;
</script>

<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import UsersRound from "@lucide/svelte/icons/users-round";
  import { m } from "@reintersect/copy/messages";
  import { circlePath, conversationPath } from "@reintersect/effect/schema";
  import { Button, relativeAge, Timestamp } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import StatusIcon from "$lib/components/circleChat/settings/StatusIcon.svelte";
  import ContextRow from "$lib/components/dms/context/ContextRow.svelte";
  import ContextSection from "$lib/components/dms/context/ContextSection.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircleMemberCount } from "$lib/hooks/useCircle.svelte";
  import ActivityCtaFact from "./ActivityCtaFact.svelte";
  import ActivityCtaHost from "./ActivityCtaHost.svelte";
  import ActivityFace from "./ActivityFace.svelte";
  import ActivitySource from "./ActivitySource.svelte";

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
  const now = Date.now();

  const recentQuery = useZeroQuery(() =>
    queries.circleChat.conversations({
      teamId: entry.subjectId,
      tab: "all",
      limit: RECENT_LIMIT,
      dir: "backward",
    }),
  );
  const decidedQuery = useZeroQuery(() =>
    queries.circleChat.conversations({
      teamId: entry.subjectId,
      tab: "all",
      phases: ["decided"],
      limit: DECIDED_LIMIT,
      dir: "backward",
    }),
  );
  const recent = $derived(recentQuery.current ?? []);
  const decided = $derived(decidedQuery.current ?? []);
  const sourceState = $derived.by(() => {
    if (recent.length > 0 || decided.length > 0 || circle?.description) return "ready";

    return recentQuery.complete ? "empty" : "loading";
  });
  const status = $derived.by(() => {
    if (circle) return "ready";
    if (circleQuery.error !== undefined) return "failed";

    return circleQuery.complete ? "missing" : "loading";
  });
</script>

{#snippet conversationRow(card: (typeof recent)[number])}
  <ContextRow
    href={conversationPath({ teamSlug: slug, postId: card.id })}
    title={card.titleText}
    machine={card.titleSource === "machine"}
  >
    {#snippet leading()}
      <StatusIcon phase={card.phase} icon={null} class="size-3.5" />
    {/snippet}
    {#snippet trailing()}
      {relativeAge(card.lastMessageAt, now, "narrow")}
    {/snippet}
  </ContextRow>
{/snippet}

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

  {#snippet source()}
    <ActivitySource
      state={sourceState}
      note={m.activity_circle_quiet()}
      href={circlePath({ teamSlug: slug })}
      hrefLabel={m.activity_open_circle()}
    >
      {#if circle?.description}
        <p
          class="line-clamp-3 text-pretty text-[13px] leading-5 text-foreground/85"
          data-cta-description=""
        >
          {circle.description}
        </p>
      {/if}
      <ContextSection
        name="recent"
        label={m.activity_circle_recent()}
        items={recent}
        key={({ id }) => id}
        row={conversationRow}
        counted={false}
      />
      <ContextSection
        name="decided"
        label={m.activity_circle_decisions()}
        items={decided}
        key={({ id }) => id}
        row={conversationRow}
        counted={false}
      />
    </ActivitySource>
  {/snippet}

  {#snippet actions()}
    <Button size="sm" class="h-8 px-3 text-[13px]" href={circlePath({ teamSlug: slug })}>
      {m.activity_open_circle()}
    </Button>
  {/snippet}
</ActivityCtaHost>
