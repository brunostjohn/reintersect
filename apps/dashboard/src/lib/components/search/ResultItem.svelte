<script lang="ts">
  import type {
    CirclesIndexDocument,
    MeiliIndexName,
    MeiliSearchDocument,
    MembersIndexDocument,
    PostsSearchDocument,
  } from "@reintersect/backend/meilisearch";
  import type { Hit } from "meilisearch";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Circle from "@lucide/svelte/icons/circle";
  import User from "@lucide/svelte/icons/user";
  import { createId } from "@paralleldrive/cuid2";
  import { Command } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { goto, preloadCode } from "$app/navigation";
  import { resolve } from "$app/paths";
  import PostResult from "$lib/components/search/PostResult.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZero } from "$lib/components/zero";
  import CirclePrefetches from "$lib/prefetches/CirclePrefetches.svelte";
  import PersonPrefetches from "$lib/prefetches/PersonPrefetches.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    hit: Hit<MeiliSearchDocument>;
    hitType: MeiliIndexName;
    query: string;
  }

  const { hit, hitType, query }: Props = $props();

  const z = useZero();

  const hasHydratedPostRelations = (
    document: MeiliSearchDocument,
  ): document is PostsSearchDocument =>
    "author" in document &&
    typeof document.author === "object" &&
    document.author !== null &&
    "circle" in document &&
    typeof document.circle === "object" &&
    document.circle !== null;

  const postHit = $derived(hitType === "posts" && hasHydratedPostRelations(hit) ? hit : null);
  const circleHit = $derived(hitType === "circles" ? (hit as CirclesIndexDocument) : null);
  const memberHit = $derived(hitType === "members" ? (hit as MembersIndexDocument) : null);

  const handleCircleSelect = async (circleSlug: string) => {
    const circleId = circleHit?.id;
    if (!circleId) return;

    await z.mutate(
      mutators.searches.create({
        id: createId(),
        query,
        circleId,
        type: "circle",
        createdAt: Date.now(),
      }),
    ).client;

    await goto(resolve(`/circles/${circleSlug}`));
  };

  const handleMemberSelect = async (memberId: string) => {
    await z.mutate(
      mutators.searches.create({
        id: createId(),
        query,
        memberId,
        type: "member",
        createdAt: Date.now(),
      }),
    ).client;
    await goto(resolve(`/people/${memberId}`));
  };

  const prefetchIntent = usePrefetchIntent(() => {
    const memberId = memberHit?.id;
    if (!memberId) return;

    void preloadCode(resolve(`/people/${memberId}`));
  });

  const circlePrefetchIntent = usePrefetchIntent(() => {
    const slug = circleHit?.slug;
    if (!slug) return;

    void preloadCode(resolve(`/circles/${slug}`));
  });
</script>

{#if prefetchIntent.active && memberHit}
  <PersonPrefetches id={memberHit.id} />
{/if}

{#if circlePrefetchIntent.active && circleHit}
  <CirclePrefetches slug={circleHit.slug} teamId={circleHit.id} />
{/if}

{#if postHit}
  <PostResult {postHit} {query} />
{/if}

{#if circleHit}
  <Command.Item
    value={circleHit.id}
    onSelect={() => handleCircleSelect(circleHit.slug)}
    {@attach circlePrefetchIntent.attach}
    class="gap-1"
  >
    <div class="flex items-center gap-1 text-muted-foreground">
      <Circle class="aspect-square h-full max-h-3 w-full max-w-3" />
      Circles
    </div>
    <ChevronRight class="size-4 text-muted-foreground" />
    <div class="flex items-center gap-1">
      <p>{circleHit.emoji}</p>
      <p>{circleHit.name}</p>
    </div>
  </Command.Item>
{/if}

{#if memberHit}
  <Command.Item
    value={memberHit.id}
    onSelect={() => handleMemberSelect(memberHit.id)}
    {@attach prefetchIntent.attach}
  >
    <div class="flex items-center gap-1 text-muted-foreground">
      <User class="aspect-square h-full max-h-3 w-full max-w-3" />
      People
    </div>
    <ChevronRight class="size-4 text-muted-foreground" />
    <div class="flex items-center gap-1">
      <AvatarWrapper memberId={memberHit.id} class="size-5" />
      <p>{memberHit.name}</p>
    </div>
  </Command.Item>
{/if}
