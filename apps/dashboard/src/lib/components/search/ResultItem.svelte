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
    z.mutate.searches.create({
      id: createId(),
      query,
    });
    await goto(resolve(`/circles/${circleSlug}`));
  };

  const handleMemberSelect = async (memberId: string) => {
    if (!hasSelectedFromPreviousSearch)
      z.mutate.searches.create({
        id: createId(),
        query,
      });
    await goto(resolve(`/people/${memberId}`));
  };
</script>

{#if postHit}
  <PostResult {postHit} {query} {hasSelectedFromPreviousSearch} />
{/if}

{#if circleHit}
  <Command.Item value={circleHit.id} onSelect={() => handleCircleSelect(circleHit.slug)}>
    <p>{circleHit.emoji}</p>
    <p>{circleHit.name}</p>
  </Command.Item>
{/if}

{#if memberHit}
  <Command.Item value={memberHit.id} onSelect={() => handleMemberSelect(memberHit.id)}>
    <Avatar.Root class="size-6">
      <Avatar.Image src={memberHit?.avatar} />
      <Avatar.Fallback class="text-[0.4rem]">
        {memberHit.firstName.charAt(0).toUpperCase()}{memberHit.lastName.charAt(0).toUpperCase()}
      </Avatar.Fallback>
    </Avatar.Root>
    <p>{memberHit.name}</p>
  </Command.Item>
{/if}
