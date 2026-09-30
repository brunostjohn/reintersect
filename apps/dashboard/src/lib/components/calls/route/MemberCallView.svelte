<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { CallEntryState } from "$lib/components/calls/callRecord";
  import type { DoorwayPerson } from "$lib/components/calls/preview/types";
  import type { RecordTarget } from "$lib/components/calls/stage/live";
  import type { CallContextTabArgs, CallMeta, CallProfile } from "$lib/components/calls/types";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { createUlid } from "@reintersect/database/ulid";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { contentToPlainText } from "@reintersect/tiptap-svelte";
  import { mutators } from "@reintersect/zero";
  import { onMount, untrack } from "svelte";
  import { beforeNavigate, goto } from "$app/navigation";
  import { participantName } from "$lib/components/calls/block/callPeople";
  import { callTitle } from "$lib/components/calls/callRecord";
  import { CallRouteController } from "$lib/components/calls/callRoute.svelte";
  import { useCallDoIt } from "$lib/components/calls/echo/useCallDoIt.svelte";
  import { provideCallChatConversation } from "$lib/components/calls/panel/callChatSurface.svelte";
  import CallContextTab from "$lib/components/calls/panel/context/CallContextTab.svelte";
  import { usePostCallsStateFor } from "$lib/components/calls/postCallsState.svelte";
  import CallPreview from "$lib/components/calls/preview/CallPreview.svelte";
  import DoorwayCatchUp from "$lib/components/calls/preview/DoorwayCatchUp.svelte";
  import { provideCallRelationships } from "$lib/components/calls/relationships/callRelationships.svelte";
  import CallStage from "$lib/components/calls/stage/CallStage.svelte";
  import LeaveCallDialog from "$lib/components/calls/stage/LeaveCallDialog.svelte";
  import { useZero } from "$lib/components/zero";
  import { useCallsLiveFeature, useMemoryExtrasFeature } from "$lib/hooks";
  import { wrapApollo } from "$lib/utils";
  import JoinTransition from "./JoinTransition.svelte";

  type Post = NonNullable<QueryResultType<typeof queries.posts.thisPost>>;

  type Call = NonNullable<QueryResultType<typeof queries.calls.byId>>;

  interface Props {
    post: Post;
    call: Call;
    teamSlug: string;
    entry: CallEntryState | undefined;
  }

  const { post, call, teamSlug, entry }: Props = $props();

  const postCalls = usePostCallsStateFor(() => ({
    postId: post.id,
    teamId: post.teamId,
    teamSlug,
  }));
  const memoryExtras = useMemoryExtrasFeature();
  const callsLive = useCallsLiveFeature();
  const zero = useZero();

  provideCallRelationships({
    callId: () => call.id,
    viewerMemberId: () => postCalls.memberId,
    enabled: () => memoryExtras.current,
  });

  provideCallChatConversation(() => ({
    callId: call.id,
    postId: post.id,
    teamId: post.teamId,
    teamSlug,
    title: callTitle(call, meta.conversationTitle),
  }));

  const profiles = $derived(
    new Map(
      call.participants.flatMap((participant): [string, CallProfile][] =>
        participant.memberId !== null && participant.member
          ? [
              [
                participant.memberId,
                {
                  name: userDisplayName(participant.member.user),
                  image: wrapApollo(participant.member.user?.image) ?? null,
                  imageTransformedAt: participant.member.user?.imageTransformedAt ?? null,
                },
              ],
            ]
          : [],
      ),
    ),
  );

  const controller = untrack(
    () =>
      new CallRouteController({
        teamSlug,
        postId: post.id,
        callId: call.id,
        entry,
        call: () => call,
        profiles: () => profiles,
      }),
  );
  const { session } = controller;

  const callDoIt = untrack(() =>
    useCallDoIt({
      callId: call.id,
      postId: post.id,
      teamId: post.teamId,
      doIts: () => session.room?.doIts ?? [],
    }),
  );

  const plainTitle = (content: JSONContent) => {
    try {
      return contentToPlainText(content, "title");
    } catch {
      return "";
    }
  };

  const meta = $derived<CallMeta>({
    circleEmoji: post.team?.emoji ?? "",
    circleName: post.team?.name ?? "",
    conversationTitle:
      plainTitle(post.title as unknown as JSONContent) || m.common_labels_untitled_conversation(),
  });
  const people = $derived(
    call.participants
      .filter((participant) => participant.present)
      .map(
        (participant): DoorwayPerson => ({
          identity: participant.identity,
          name: participantName(participant),
          kind: participant.kind,
          memberId: participant.memberId,
          image: wrapApollo(participant.member?.user?.image) ?? null,
          imageTransformedAt: participant.member?.user?.imageTransformedAt ?? null,
        }),
      ),
  );
  const record = $derived<RecordTarget>({
    callId: call.id,
    postId: post.id,
    timelineOriginMs: call.timelineOriginMs,
    actions: { postToConversation: (node) => postQuote(node) },
  });
  const closed = $derived(call.status === "ended" || call.status === "cancelled");
  const canEnd = $derived(postCalls.canEnd(call));
  const pastDoorway = $derived(session.phase !== "preview" && session.phase !== "connecting");
  const live = $derived(session.room !== null && pastDoorway);
  const doorwayCatchUpShown = $derived(callsLive.current && call.status === "live");
  const doorwayAsideShown = $derived(doorwayCatchUpShown || memoryExtras.current);

  let leaveDialogOpen = $state(false);
  let pendingTarget = $state.raw<URL | null>(null);

  beforeNavigate((navigation) => {
    if (navigation.willUnload || !session.live) return;

    navigation.cancel();
    pendingTarget = navigation.to?.url ?? null;
    leaveDialogOpen = true;
  });

  const confirmLeave = async () => {
    const target = pendingTarget;

    pendingTarget = null;
    await controller.leave("navigation");

    if (target !== null) await goto(target);
  };

  const postQuote = async (node: JSONContent) => {
    const createdAt = Date.now();
    const { client, server } = zero.mutate(
      mutators.comment.create({
        content: { type: "doc", content: [node] },
        postId: post.id,
        id: createId(),
        createdAt,
        eventId: createUlid(createdAt),
        threadSubscriberId: createId(),
        postSubscriberId: createId(),
      }),
    );
    const optimistic = await client.catch(() => ({ type: "error" as const }));

    if (optimistic.type === "error") return false;

    const confirmed = await server.catch(() => ({ type: "error" as const }));

    return confirmed.type === "success";
  };

  const guardUnload = (event: BeforeUnloadEvent) => {
    if (session.live) event.preventDefault();
  };

  $effect(() => {
    if (closed) untrack(() => session.preview.destroy());
  });

  onMount(() => {
    if (!closed) controller.start();

    return () => controller.destroy();
  });
</script>

<svelte:window onbeforeunload={guardUnload} onpagehide={() => void controller.leave("unload")} />

{#snippet doorwayCatchUp()}
  <DoorwayCatchUp callId={call.id} selfMemberId={postCalls.memberId} live={doorwayCatchUpShown} />
{/snippet}

{#snippet context(args: CallContextTabArgs)}
  <CallContextTab callId={call.id} {args} enabled={memoryExtras.current} />
{/snippet}

<JoinTransition {live} onStage={session.releasePreview}>
  {#snippet stage()}
    {#if session.room}
      <CallStage
        room={session.room}
        {meta}
        viewer="member"
        teamId={post.teamId}
        {canEnd}
        bind:panelOpen={() => session.panelOpen, session.setPanelOpen}
        bind:panelTab={() => session.panelTab, session.setPanelTab}
        onLeave={() => void controller.leaveToConversation()}
        onEnd={controller.end}
        onRejoin={() => void controller.rejoin()}
        onShortcut={session.onShortcut}
        contextTab={memoryExtras.current || callsLive.current ? context : undefined}
        liveEnabled={callsLive.current}
        onRewindOpened={session.trackRewindOpened}
        onEchoOpened={session.trackEchoOpened}
        onNudgeRequested={session.trackNudgeRequested}
        onCatchUpShown={session.trackCatchUpShown}
        onCatchUpOpened={session.trackCatchUpOpened}
        {record}
        onRecordOpened={session.trackRecordOpened}
        doIt={callDoIt.start}
        doItItem={callDoIt.startItem}
        doItBlocked={callDoIt.blocked}
        onPoppedOut={session.trackPoppedOut}
        onCaptionsToggled={session.trackCaptionsToggled}
      />
    {/if}
  {/snippet}

  {#snippet doorway()}
    <CallPreview
      {meta}
      callTitle={call.title ?? null}
      joinFailed={controller.joinFailed}
      {people}
      presentCount={people.length}
      media={{
        choice: session.preview.choice,
        devices: session.preview.devices,
        stream: session.preview.stream,
        speakerSelect: session.speakerSelect,
        permissionDenied: session.preview.permissionDenied,
      }}
      scheduledFor={call.status === "scheduled" ? call.scheduledFor : null}
      {closed}
      joining={session.phase !== "preview"}
      conversationPath={controller.conversationPath}
      onMediaChange={(choice) => void session.preview.update(choice)}
      onJoin={(choice) => void controller.join(choice)}
      onCopyLink={() => void postCalls.copyLink(call, "menu")}
      aside={doorwayAsideShown ? doorwayCatchUp : undefined}
    />
  {/snippet}
</JoinTransition>

<LeaveCallDialog
  bind:open={leaveDialogOpen}
  onLeave={() => void confirmLeave()}
  onStay={() => (pendingTarget = null)}
/>
