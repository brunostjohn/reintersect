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

  interface Props {
    hit: Hit<MeiliIndexDocument>;
    hitType: MeiliIndexName;
  }

  const { hit, hitType }: Props = $props();

  const postHit = $derived(hitType === "posts" ? (hit as PostsIndexDocument) : null);
  const circleHit = $derived(hitType === "circles" ? (hit as CirclesIndexDocument) : null);
  const memberHit = $derived(hitType === "members" ? (hit as MembersIndexDocument) : null);
</script>

{#if postHit}
  <PostResult {postHit} />
{/if}

{#if circleHit}
  <Command.Item value={circleHit.id} onSelect={() => goto(resolve(`/circles/${circleHit.slug}`))}>
    <p>{circleHit.emoji}</p>
    <p>{circleHit.name}</p>
  </Command.Item>
{/if}

{#if memberHit}
  <Command.Item value={memberHit.id} onSelect={() => goto(resolve(`/people/${memberHit.id}`))}>
    <Avatar.Root class="size-6">
      <Avatar.Image src={memberHit?.avatar} />
      <Avatar.Fallback class="text-[0.4rem]">
        {memberHit.firstName.charAt(0).toUpperCase()}{memberHit.lastName.charAt(0).toUpperCase()}
      </Avatar.Fallback>
    </Avatar.Root>
    <p>{memberHit.name}</p>
  </Command.Item>
{/if}
