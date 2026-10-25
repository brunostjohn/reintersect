<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
  import { buttonVariants } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { mirrorDetached } from "$lib/components/calls/callMirror";
  import { provideCallNoun } from "$lib/components/calls/callNoun.svelte";
  import { callPath } from "$lib/components/calls/callPaths";
  import ConnectedCallView from "$lib/components/calls/route/ConnectedCallView.svelte";
  import MemberCallView from "$lib/components/calls/route/MemberCallView.svelte";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";
  import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";

  const { data }: PageProps = $props();

  provideCallNoun(() => "meeting");

  const appShell = useAppShellContext();
  const callsFlag = useFeatureFlag(
    () => "calls",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  const { postId, teamSlug, callId } = $derived(data);

  const postQuery = useZeroQuery(() => queries.posts.thisPost({ postId }));
  const callQuery = useZeroQuery(() =>
    callsFlag.flagValue ? queries.calls.byId({ callId }) : undefined,
  );
  const mirrorQuery = useZeroQuery(() =>
    callsFlag.flagValue ? queries.calls.mirrorById({ mirrorId: callId }) : undefined,
  );

  const post = $derived(postQuery.current ?? null);
  const call = $derived(callsFlag.flagValue ? (callQuery.current ?? null) : null);
  const mirror = $derived(
    callsFlag.flagValue && mirrorQuery.current?.postId === postId ? mirrorQuery.current : null,
  );
  const ongoingCall = $derived.by(() => {
    if (!(callQuery.complete && mirrorQuery.complete) || call !== null || mirror !== null)
      return undefined;

    const calls = post?.calls ?? [];

    return (
      calls.find(({ status }) => status === "live") ??
      calls.find(({ status, scheduledFor }) => status === "scheduled" && scheduledFor === null)
    );
  });
  const missing = $derived(
    (callsFlag.flagResolved && !callsFlag.flagValue) ||
      (postQuery.complete && post === null) ||
      (callQuery.complete &&
        call === null &&
        mirrorQuery.complete &&
        mirror === null &&
        ongoingCall === undefined),
  );
  const title = $derived.by(() => {
    if (post === null) return null;

    try {
      return conversationTitleLabel(post, "");
    } catch {
      return null;
    }
  });

  const circleConnection = useCircleConnection(() => post?.teamId);
  provideCircleWritable(() => circleConnection.writable);

  const detached = $derived(
    mirror !== null &&
      circleConnection.complete &&
      mirrorDetached({ originPeerId: mirror.originPeerId, connection: circleConnection.identity }),
  );

  onMount(() => {
    appShell.setHideMobileTopbar(true);

    return () => {
      appShell.setHideMobileTopbar(false);
    };
  });

  $effect(() => {
    const target = ongoingCall;

    if (target === undefined || target.id === callId) return;

    void goto(callPath({ teamSlug, postId, callId: target.id }), {
      replaceState: true,
      state: page.state,
    });
  });

  useTitle((titleStore) => {
    if (title) titleStore.title = m.calls_stage_member_page_title({ title, noun: "meeting" });
  });
</script>

<div class="h-full min-h-0 w-full">
  {#if post && call}
    {#key call.id}
      <MemberCallView {post} {call} {teamSlug} entry={page.state.callEntry} />
    {/key}
  {:else if post && mirror}
    {#key mirror.id}
      <ConnectedCallView {post} {mirror} {teamSlug} {detached} entry={page.state.callEntry} />
    {/key}
  {:else if missing}
    <div class="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <p class="text-sm text-muted-foreground">
        {m.calls_stage_member_page_missing({ noun: "meeting" })}
      </p>
      <a
        href={resolve(`/circles/${teamSlug}/conversation/${postId}`)}
        class={buttonVariants({ variant: "outline", size: "sm" })}
      >
        {m.calls_stage_back_to_conversation()}
      </a>
    </div>
  {/if}
</div>
