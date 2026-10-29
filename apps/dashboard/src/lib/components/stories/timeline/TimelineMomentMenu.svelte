<script lang="ts">
  import type { TimelineMoment } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Link from "@lucide/svelte/icons/link";
  import { m } from "@reintersect/copy/messages";
  import { callPath, conversationPath } from "@reintersect/effect/schema";
  import { copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    moment: TimelineMoment;
  }

  const { moment }: Props = $props();

  const conversation = useZeroQuery(() =>
    moment.sourceKind === "conversation" && moment.postId !== null
      ? queries.posts.reference({ postId: moment.postId })
      : undefined,
  );
  const decision = useZeroQuery(() =>
    moment.sourceKind === "decision" && moment.decisionId !== null
      ? queries.citations.citedSource({ kind: "resolution_note", ref: moment.decisionId })
      : undefined,
  );
  const call = useZeroQuery(() =>
    moment.sourceKind === "call" && moment.callId !== null
      ? queries.calls.reference({ callId: moment.callId })
      : undefined,
  );

  const conversationHref = $derived.by(() => {
    const post = conversation.current;

    return post?.team ? conversationPath({ postId: post.id, teamSlug: post.team.slug }) : undefined;
  });
  const decisionHref = $derived.by(() => {
    const post = decision.current;

    return post?.team ? conversationPath({ postId: post.id, teamSlug: post.team.slug }) : undefined;
  });
  const callHref = $derived.by(() => {
    const record = call.current;

    return record?.post && record.team
      ? callPath({ callId: record.id, postId: record.post.id, teamSlug: record.team.slug })
      : undefined;
  });
  const href = $derived(conversationHref ?? decisionHref ?? callHref);

  const open = () => {
    if (href !== undefined) void goto(href);
  };

  const copyLink = async () => {
    if (href === undefined) return;

    try {
      await copyTextToClipboard(new URL(href, window.location.origin).toString());
    } catch {
      toast.error(m.common_feedback_couldnt_copy_link());
    }
  };
</script>

<DropdownContextMenu.Item disabled={href === undefined} onSelect={open}>
  <ArrowUpRight class="mr-2 size-4" />
  <span>{m.stories_timeline_moment_open({ kind: moment.kind })}</span>
</DropdownContextMenu.Item>

<DropdownContextMenu.Item disabled={href === undefined} onSelect={() => void copyLink()}>
  <Link class="mr-2 size-4" />
  <span>{m.common_actions_copy_link()}</span>
</DropdownContextMenu.Item>
