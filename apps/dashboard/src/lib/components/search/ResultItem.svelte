<script lang="ts">
  import { resolve } from "$app/paths";
  import type {
    MeiliIndexDocument,
    MeiliIndexName,
    PostsIndexDocument,
    CirclesIndexDocument,
    MembersIndexDocument,
  } from "@reintersect/backend/meilisearch";
  import type { Hit } from "meilisearch";
  import { Avatar, Command } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import PostResult from "./PostResult.svelte";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { Circle, ChevronRight, User } from "@reintersect/ui/icons";

  interface Props {
    hit: Hit<MeiliIndexDocument>;
    hitType: MeiliIndexName;
    query: string;
    hasSelectedFromPreviousSearch: boolean;
  }

  const { hit, hitType, query, hasSelectedFromPreviousSearch }: Props = $props();

  const z = useZero();

  const postHit = $derived(hitType === "posts" ? (hit as PostsIndexDocument) : null);
  const circleHit = $derived(hitType === "circles" ? (hit as CirclesIndexDocument) : null);
  const memberHit = $derived(hitType === "members" ? (hit as MembersIndexDocument) : null);

  const handleCircleSelect = async (circleSlug: string) => {
    const circleId = circleHit?.id;
    if (!circleId) return;

    if (!hasSelectedFromPreviousSearch)
      await z.mutate.searches.create({
        id: createId(),
        query,
        circleId,
        type: "circle",
      }).client;

    await goto(resolve(`/circles/${circleSlug}`));
  };

  const handleMemberSelect = async (memberId: string) => {
    if (!hasSelectedFromPreviousSearch)
      await z.mutate.searches.create({
        id: createId(),
        query,
        memberId,
        type: "member",
      }).client;
    await goto(resolve(`/people/${memberId}`));
  };
</script>

{#if postHit}
  <PostResult {postHit} {query} {hasSelectedFromPreviousSearch} />
{/if}

{#if circleHit}
  <Command.Item
    value={circleHit.id}
    onSelect={() => handleCircleSelect(circleHit.slug)}
    class="gap-1"
  >
    <div class="text-muted-foreground flex items-center gap-1">
      <Circle class="aspect-square h-full max-h-3 w-full max-w-3" />
      Circles
    </div>
    <ChevronRight class="text-muted-foreground size-4" />
    <div class="flex items-center gap-1">
      <p>{circleHit.emoji}</p>
      <p>{circleHit.name}</p>
    </div>
  </Command.Item>
{/if}

{#if memberHit}
  <Command.Item value={memberHit.id} onSelect={() => handleMemberSelect(memberHit.id)}>
    <div class="text-muted-foreground flex items-center gap-1">
      <User class="aspect-square h-full max-h-3 w-full max-w-3" />
      People
    </div>
    <ChevronRight class="text-muted-foreground size-4" />
    <div class="flex items-center gap-1">
      <Avatar.Root class="size-5">
        <Avatar.Image src={memberHit?.avatar} />
        <Avatar.Fallback class="text-[0.5rem]">
          {memberHit.firstName.charAt(0).toUpperCase()}{memberHit.lastName.charAt(0).toUpperCase()}
        </Avatar.Fallback>
      </Avatar.Root>
      <p>{memberHit.name}</p>
    </div>
  </Command.Item>
{/if}
