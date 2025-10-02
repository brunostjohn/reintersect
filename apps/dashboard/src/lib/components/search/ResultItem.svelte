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

  interface Props {
    hit: Hit<MeiliIndexDocument>;
    hitType: MeiliIndexName;
  }

  const { hit, hitType }: Props = $props();
  $inspect(hitType);
  $inspect(hit);

  const postHit = $derived(hitType === "posts" ? (hit as PostsIndexDocument) : null);
  const circleHit = $derived(hitType === "circles" ? (hit as CirclesIndexDocument) : null);
  const memberHit = $derived(hitType === "members" ? (hit as MembersIndexDocument) : null);
</script>

{#if postHit}
  <a class="contents" href={resolve(`/circles/${postHit.teamSlug}/conversation/${postHit.id}`)}>
    <div>
      <p>{postHit.titleWithoutMarkdown}</p>
    </div>
  </a>
{/if}

{#if circleHit}
  <a class="contents" href={resolve(`/circles/${circleHit.slug}`)}>
    <div>
      <p>{circleHit.name}</p>
    </div>
  </a>
{/if}

{#if memberHit}
  <a class="contents" href={resolve(`/people/${memberHit.id}`)}>
    <div>
      <p>{memberHit.name}</p>
    </div>
  </a>
{/if}
