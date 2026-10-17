<script module lang="ts">
  import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
  import type { PostCountsSource } from "@reintersect/zero/helpers";
  import type { CirclePost } from "$lib/components/teams/types";
  import { postCounts } from "@reintersect/zero/helpers";

  export const postPublicLinkSource = (
    post: Pick<CirclePost, "id" | "teamId" | "appStreamId" | "author"> & PostCountsSource,
  ) =>
    ({
      kind: "post",
      postId: post.id,
      teamId: post.teamId,
      replyCount: postCounts(post).commentCount,
      unsupported:
        post.appStreamId !== null || post.author?.kind === "app" || post.author?.kind === "agent",
    }) satisfies PublicLinkSource;
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { PublicLinkEntry } from "@reintersect/effect/publicLinks";
  import type { queries } from "@reintersect/zero";
  import PublicLinkChip from "$lib/components/publicLinks/PublicLinkChip.svelte";
  import PublicLinkDialog from "$lib/components/publicLinks/PublicLinkDialog.svelte";
  import { usePublicLink } from "$lib/components/publicLinks/usePublicLink.svelte";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
  }

  const { post }: Props = $props();

  const source = $derived(postPublicLinkSource(post));
  const publicLink = usePublicLink(() => source);
  const shared = $derived(post.publicLinks.some((link) => link.kind === "post"));

  let dialogOpen = $state(false);
  let entry = $state<PublicLinkEntry>("post_menu");

  export const open = (from: PublicLinkEntry = "post_menu") => {
    entry = from;
    dialogOpen = true;
  };
</script>

{#if shared}
  <PublicLinkChip
    kind="post"
    size="row"
    onOpen={publicLink.shareable ? () => open("post_chip") : undefined}
  />
{/if}

{#if dialogOpen}
  <PublicLinkDialog bind:open={dialogOpen} {source} {entry} />
{/if}
