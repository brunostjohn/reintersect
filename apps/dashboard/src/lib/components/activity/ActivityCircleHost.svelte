<script module lang="ts">
  const RECENT_LIMIT = 5;

  const NAMES = new Intl.ListFormat(undefined, { style: "short", type: "conjunction" });

  const DECIDED_LIMIT = 3;

  const FACEPILE = 3;
</script>

<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import UsersRound from "@lucide/svelte/icons/users-round";
  import { m } from "@reintersect/copy/messages";
  import { conversationPath } from "@reintersect/effect/schema";
  import { relativeAge } from "@reintersect/ui";
  import { getCircleMembersCountQuery, queries } from "@reintersect/zero";
  import CircleBannerStrip from "$lib/components/circleAbout/CircleBannerStrip.svelte";
  import StatusIcon from "$lib/components/circleChat/settings/StatusIcon.svelte";
  import ContextRow from "$lib/components/dms/context/ContextRow.svelte";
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
  const slug = $derived(circle?.slug ?? entry.circle?.slug ?? "");
  const memberCount = useCircleMemberCount(() => slug);
  const members = $derived(memberCount.current);
  const peopleQuery = useZeroQuery(() =>
    slug === "" ? undefined : getCircleMembersCountQuery({ circleSlug: slug }),
  );
  const people = $derived(
    (peopleQuery.current ?? []).slice(0, FACEPILE).flatMap(({ member }) =>
      member?.user
        ? [
            {
              id: member.id,
              name: member.user.name,
              firstName: member.user.name.split(" ")[0] ?? member.user.name,
              image: member.user.image ?? null,
            },
          ]
        : [],
    ),
  );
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
  const decided = $derived(decidedQuery.current ?? []);
  const recent = $derived(
    (recentQuery.current ?? []).filter(({ id }) => !decided.some((card) => card.id === id)),
  );
  const recentState = $derived.by(() => {
    if (recent.length > 0) return "ready";

    return recentQuery.complete ? "empty" : "loading";
  });
  const status = $derived.by(() => {
    if (circle) return "ready";
    if (circleQuery.error !== undefined) return "failed";

    return circleQuery.complete ? "missing" : "loading";
  });
</script>

{#snippet conversationList(cards: typeof recent)}
  <ul class="-mx-2 flex flex-col">
    {#each cards as card (card.id)}
      <li>{@render conversationRow(card)}</li>
    {/each}
  </ul>
{/snippet}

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
  onretry={circleQuery.refetch}
>
  {#snippet lead()}
    {#if emoji}
      <span>{emoji}</span>
    {:else}
      <UsersRound />
    {/if}
  {/snippet}

  {#snippet facts()}
    {#if members}
      <ActivityCtaFact data-cta-members={members.count}>
        {#snippet lead()}
          {#if people.length > 0}
            <span class="flex items-center -space-x-1">
              {#each people as person (person.id)}
                <ActivityFace {person} sizes="20px" class="size-5 ring-2 ring-background" />
              {/each}
            </span>
          {:else}
            <UsersRound class="size-4" aria-hidden="true" />
          {/if}
        {/snippet}
        {#if members.count <= FACEPILE && people.length === members.count}
          {NAMES.format(people.map(({ firstName }) => firstName))}
        {:else if members.capped}
          {m.activity_circle_members_capped({ count: members.count })}
        {:else}
          {m.activity_circle_members({ count: members.count })}
        {/if}
      </ActivityCtaFact>
    {/if}
  {/snippet}

  {#snippet source()}
    {#if circle?.image || circle?.description}
      <div class="flex flex-col gap-4" data-cta-circle-identity="">
        {#if circle?.image}
          <CircleBannerStrip image={circle.image} sizes="640px" class="rounded-lg" />
        {/if}
        {#if circle?.description}
          <p class="text-pretty text-sm leading-6 text-muted-foreground" data-cta-description="">
            {circle.description}
          </p>
        {/if}
      </div>
    {/if}
    <ActivitySource label={m.activity_circle_recent()} state={recentState}>
      {@render conversationList(recent)}
    </ActivitySource>
    {#if decided.length > 0}
      <ActivitySource label={m.activity_circle_decisions()} state="ready">
        {@render conversationList(decided)}
      </ActivitySource>
    {/if}
  {/snippet}
</ActivityCtaHost>
