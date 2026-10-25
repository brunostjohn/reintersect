<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { CallEntryState } from "$lib/components/calls/callRecord";
  import type { CallDoItTarget } from "$lib/components/calls/echo/types";
  import type { DoorwayPerson } from "$lib/components/calls/preview/types";
  import type { RecordTarget } from "$lib/components/calls/stage/live";
  import type {
    CallContextTabArgs,
    CallEcho,
    CallLiveItem,
    CallMeta,
    CallProfile,
  } from "$lib/components/calls/types";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { createUlid } from "@reintersect/database/ulid";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
  import { mutators } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { fade } from "svelte/transition";
  import { participantName } from "$lib/components/calls/block/callPeople";
  import { callTitle, plainPostTitle } from "$lib/components/calls/callRecord";
  import { CallRouteController } from "$lib/components/calls/callRoute.svelte";
  import { doItWindow, refusedDoItStart } from "$lib/components/calls/echo/doIt";
  import { useOneTapDoIt } from "$lib/components/calls/echo/useOneTapDoIt.svelte";
  import { provideCallChatConversation } from "$lib/components/calls/panel/callChatSurface.svelte";
  import CallContextTab from "$lib/components/calls/panel/context/CallContextTab.svelte";
  import { usePostCallsStateFor } from "$lib/components/calls/postCallsState.svelte";
  import CallPreview from "$lib/components/calls/preview/CallPreview.svelte";
  import DoorwayCatchUp from "$lib/components/calls/preview/DoorwayCatchUp.svelte";
  import RecorderListening from "$lib/components/calls/recorder/RecorderListening.svelte";
  import RoomRecorder from "$lib/components/calls/recorder/RoomRecorder.svelte";
  import { provideCallRelationships } from "$lib/components/calls/relationships/callRelationships.svelte";
  import CallStage from "$lib/components/calls/stage/CallStage.svelte";
  import { provideConversationCorrections } from "$lib/components/circleChat/corrections/corrections.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useZero } from "$lib/components/zero";
  import { useCallsLiveFeature, useMemoryExtrasFeature } from "$lib/hooks";
  import { wrapApollo } from "$lib/utils";
  import CallRouteShell from "./CallRouteShell.svelte";
  import JoinTransition from "./JoinTransition.svelte";
  import { isRecorderMode } from "./recorderMode";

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
  const circleWritable = useCircleWritable();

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

  provideConversationCorrections(() => post.teamId);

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
        enterable: () => enterable,
      }),
  );
  const { session } = controller;

  const callDoIt = useOneTapDoIt({
    postId: () => post.id,
    teamId: () => post.teamId,
    context: ({ id, task, atMs }: CallDoItTarget) =>
      atMs === null ? null : { task, call: { callId: call.id, echoId: id, ...doItWindow(atMs) } },
    analytics: ({ source }: CallDoItTarget) => ({ source, call_id: call.id }),
    refused: ({ id }: CallDoItTarget) => refusedDoItStart(() => session.room?.doIts ?? [], id),
  });

  const doItEcho = (echo: CallEcho) =>
    callDoIt.start({ id: echo.id, task: echo.text, atMs: echo.atMs, source: "call_request" });

  const doItItem = (item: CallLiveItem) =>
    callDoIt.start({ id: item.id, task: item.text, atMs: item.atMs, source: "call_item" });

  const meetingTitle = $derived.by(() => {
    try {
      return conversationTitleLabel(post, "");
    } catch {
      return "";
    }
  });
  const meta = $derived<CallMeta>({
    circleEmoji: post.team?.emoji ?? "",
    circleName: post.team?.name ?? "",
    conversationTitle:
      call.origin === "room"
        ? meetingTitle || m.calls_room_untitled()
        : plainPostTitle(post.title, post.aiGeneratedTitle),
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
          room: participant.roomDevice,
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
  const enterable = $derived(!closed && circleWritable.current);
  const canEnd = $derived(postCalls.canEnd(call));
  const pastDoorway = $derived(session.phase !== "preview" && session.phase !== "connecting");
  const live = $derived(session.room !== null && pastDoorway);
  const doorwayCatchUpShown = $derived(callsLive.current && call.status === "live");
  const doorwayAsideShown = $derived(doorwayCatchUpShown || memoryExtras.current);
  const recorderMode = $derived(session.room !== null && isRecorderMode(session.room));
  const roomEntry = $derived(
    controller.roomDevice && !controller.joinFailed && session.phase !== "preview",
  );
  const STAGE_SWAP = { duration: 200 };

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
</script>

{#snippet doorwayCatchUp()}
  <DoorwayCatchUp callId={call.id} selfMemberId={postCalls.memberId} live={doorwayCatchUpShown} />
{/snippet}

{#snippet context(args: CallContextTabArgs)}
  <CallContextTab
    callId={call.id}
    args={circleWritable.current
      ? args
      : { ...args, nudge: undefined, dismissItem: undefined, reassignItem: undefined }}
    enabled={memoryExtras.current}
  />
{/snippet}

<CallRouteShell {controller}>
  <JoinTransition {live} onStage={session.releasePreview}>
    {#snippet stage()}
      {#if session.room}
        <div class="grid size-full min-h-0 [&>*]:col-start-1 [&>*]:row-start-1 [&>*]:min-h-0">
          {#if recorderMode}
            <div transition:fade={STAGE_SWAP}>
              <RoomRecorder
                room={session.room}
                callId={call.id}
                postId={post.id}
                title={meetingTitle}
                {profiles}
                viewerMemberId={postCalls.memberId}
                {canEnd}
                contextEnabled={memoryExtras.current}
                liveEnabled={callsLive.current}
                onEnd={controller.end}
                onLeave={() => void controller.leaveToConversation()}
                onRejoin={() => void controller.rejoin()}
                doItItem={circleWritable.current ? doItItem : undefined}
                doItBlocked={callDoIt.blocked}
                onCaptionsToggled={session.trackCaptionsToggled}
              />
            </div>
          {:else}
            <div transition:fade={STAGE_SWAP}>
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
                record={circleWritable.current ? record : undefined}
                onRecordOpened={session.trackRecordOpened}
                doIt={circleWritable.current ? doItEcho : undefined}
                doItItem={circleWritable.current ? doItItem : undefined}
                doItBlocked={callDoIt.blocked}
                onPoppedOut={session.trackPoppedOut}
                onCaptionsToggled={session.trackCaptionsToggled}
              />
            </div>
          {/if}
        </div>
      {/if}
    {/snippet}

    {#snippet doorway()}
      {#if roomEntry}
        <div class="grid size-full place-items-center bg-background">
          <RecorderListening track={null} hearing="starting" />
        </div>
      {:else}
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
          onJoin={circleWritable.current ? (choice) => void controller.join(choice) : undefined}
          onCopyLink={circleWritable.current ? () => void postCalls.copyLink(call, "menu") : undefined}
          aside={doorwayAsideShown ? doorwayCatchUp : undefined}
        />
      {/if}
    {/snippet}
  </JoinTransition>
</CallRouteShell>
