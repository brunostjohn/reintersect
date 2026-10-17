<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import { cn } from "@reintersect/ui/utils";
  import CallActionButton from "$lib/components/calls/CallActionButton.svelte";
  import { useCallIntent } from "$lib/components/calls/callIntent.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { isUnpromotedAppConversation } from "$lib/components/teams/apps/appConversation";
  import DecideActionButton from "$lib/components/teams/postView/DecideActionButton.svelte";
  import ExecuteActionButton from "$lib/components/teams/postView/ExecuteActionButton.svelte";
  import { useExecuteIntent } from "$lib/components/teams/postView/executeIntent.svelte";
  import PostReactionPickerButton from "$lib/components/teams/postView/PostReactionPickerButton.svelte";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    onSubmitReaction?: (emoji: string) => void;
    onExecute: () => void;
    onResolve: () => void;
    variant?: "default" | "floating";
  }

  const { post, onSubmitReaction, onExecute, onResolve, variant = "default" }: Props = $props();

  const circleWritable = useCircleWritable();
  const executeIntent = useExecuteIntent(() => ({
    postId: post.id,
    teamId: post.teamId,
    source: "actions_bar",
    onOpenDialog: onExecute,
  }));
  const callIntent = useCallIntent(() => ({
    postId: post.id,
    teamId: post.teamId,
    teamSlug: post.team?.slug ?? "",
    source: variant === "floating" ? "floating_header" : "actions_bar",
  }));

  const inCircle = $derived(!isUnpromotedAppConversation(post));
</script>

<div class={cn("flex items-center", variant === "default" && "mr-1")}>
  {#if variant === "default" && circleWritable.current}
    <PostReactionPickerButton {post} {onSubmitReaction} />
  {/if}
  {#if inCircle}
    <DecideActionButton {onResolve} {variant} />
  {/if}
  {#if inCircle && executeIntent.enabled}
    <ExecuteActionButton intent={executeIntent} {variant} />
  {/if}
  {#if post.team?.slug && circleWritable.current}
    <CallActionButton intent={callIntent} {variant} />
  {/if}
</div>
