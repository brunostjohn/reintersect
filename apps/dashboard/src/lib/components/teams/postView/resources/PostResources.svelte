<script lang="ts">
  import type { PostLinkRowData } from "./PostLinkResourceRow.svelte";
  import type { ResourceRow } from "./types";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { mutators, queries } from "@reintersect/zero";
  import { SvelteSet } from "svelte/reactivity";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useMemoryExtrasFeature, useOrgPermissions } from "$lib/hooks";
  import PostResourcesBlock from "./PostResourcesBlock.svelte";
  import { ledgerLinkRow, strongestPerPost } from "./postLinkRows";

  const MANAGE_ROLES: readonly string[] = ["admin", "owner"];

  interface Props {
    postId: string;
  }

  const { postId }: Props = $props();

  const auth = useAuthContext();
  const extras = useMemoryExtrasFeature();
  const orgPermissions = useOrgPermissions();

  const postQuery = useZeroQuery(() => queries.posts.thisPost({ postId }));
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());

  const dismissedRefs = new SvelteSet<string>();

  const post = $derived(postQuery.current);
  const resources = $derived(
    (post?.resources ?? []).filter((row) => !dismissedRefs.has(row.externalRef)),
  );
  const linked = $derived(resources.filter(({ boundBy }) => boundBy !== "related"));
  const related = $derived(resources.filter(({ boundBy }) => boundBy === "related"));
  const linkRows = $derived(
    strongestPerPost(
      [
        ...(post?.mentions ?? []).flatMap((link) =>
          ledgerLinkRow({ flow: "outgoing", link, post: link.toPost }),
        ),
        ...(post?.mentionedIn ?? []).flatMap((link) =>
          ledgerLinkRow({ flow: "incoming", link, post: link.fromPost }),
        ),
      ],
      postId,
    ),
  );
  const mentionRows = $derived(linkRows.filter(({ kind }) => kind === "mention"));
  const relatedPostRows = $derived(linkRows.filter(({ kind }) => kind !== "mention"));

  const circleRole = $derived(
    (circlesQuery.current ?? []).find(({ teamId }) => teamId === post?.teamId)?.role,
  );
  const canManage = $derived(
    post?.authorId === auth.memberId ||
      (circleRole !== undefined && MANAGE_ROLES.includes(circleRole)) ||
      orgPermissions.hasRole(MANAGE_ROLES),
  );

  const dismiss = useZeroMutation(() => ({
    mutator: mutators.post.dismissResource,
    errorMessage: m.circles_resource_remove_failed(),
    onServerFailure: (_failure, args) => {
      dismissedRefs.delete(args.externalRef);
    },
  }));
  const restore = useZeroMutation(() => ({
    mutator: mutators.post.restoreResource,
    errorMessage: m.circles_resource_restore_failed(),
  }));

  const undo = (row: ResourceRow) => {
    dismissedRefs.delete(row.externalRef);
    void restore.mutate({ postId, provider: row.provider, externalRef: row.externalRef });
  };

  const dismissLink = useZeroMutation(() => ({
    mutator: mutators.post.dismissLink,
    errorMessage: m.circles_resource_remove_conversation_failed(),
  }));

  const unlinkPost = (row: PostLinkRowData) => {
    void dismissLink.mutate({
      fromPostId: row.fromPostId,
      toPostId: row.toPostId,
      kind: row.kind,
    });
  };

  const unlink = (row: ResourceRow) => {
    dismissedRefs.add(row.externalRef);
    void dismiss.mutate({
      id: createId(),
      postId,
      provider: row.provider,
      externalRef: row.externalRef,
      ...(row.url === null ? {} : { url: row.url }),
      title: row.title,
    });
    toast(m.circles_resource_removed(), {
      action: { label: m.circles_resource_undo(), onClick: () => undo(row) },
    });
  };
</script>

{#if extras.current}
  <PostResourcesBlock
    {postId}
    {linked}
    {related}
    {canManage}
    mentions={mentionRows}
    relatedPosts={relatedPostRows}
    onunlink={unlink}
    onunlinkPost={unlinkPost}
    onopenPost={({ href }) => void goto(href)}
  />
{/if}
